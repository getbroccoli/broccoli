import { once } from "node:events";
import { connect } from "node:net";
import { configuredCandidateAdmission, modulePackageCatalog, selfHostedSlots } from "@broccoli/api";
import { sql, type Orm } from "@broccoli/sdk/db";
import pg from "pg";
import { expect, vi } from "vitest";

import {
  exampleFieldsModule,
  fetchReadiness,
  freePort,
  holdStartupTable,
  holdMigrationLock,
  startTestBroccoliServer,
  tempSandboxFolder,
  test,
  waitForStartup,
} from "#test/support";

test("losing the writer cancels supervised startup and its migration lock wait", async ({
  databaseUrl,
  orm,
}) => {
  const port = await freePort();
  const lock = await holdMigrationLock(databaseUrl);
  const startup = startTestBroccoliServer(databaseUrl, { port, supervisedJobs: {} });
  const rejected = vi.fn();
  void startup.catch(rejected);
  try {
    await expect.poll(() => lock.hasWaitingSession(), { timeout: 10_000 }).toBe(true);
    await retireWriter(orm);
    await expect.poll(() => rejected.mock.calls.length, { timeout: 5_000 }).toBe(1);
    await expect.poll(() => lock.hasWaitingSession()).toBe(false);
    await expectHttpClosed(port);
  } finally {
    await lock.release();
    await startup.then(
      (server) => server.stop(),
      () => {},
    );
  }
});

test("losing the writer keeps HTTP closed and closes a slot that finishes opening late", async ({
  databaseUrl,
  orm,
}) => {
  const port = await freePort();
  const entered = Promise.withResolvers<AbortSignal | undefined>();
  const listener = Promise.withResolvers<{ close(): Promise<void> }>();
  const close = vi.fn(() => Promise.resolve());
  const startup = startTestBroccoliServer(databaseUrl, {
    port,
    supervisedJobs: {},
    slots: () => ({
      jobs: {},
      events: {},
      listen(signal?: AbortSignal) {
        entered.resolve(signal);
        return listener.promise;
      },
    }),
  });
  const rejected = vi.fn();
  void startup.catch(rejected);
  try {
    const signal = await Promise.race([
      entered.promise,
      startup.then(() => {
        throw new Error("Started before the slot opened");
      }),
    ]);
    await expectHttpClosed(port);
    await retireWriter(orm);
    await expect.poll(() => rejected.mock.calls.length, { timeout: 5_000 }).toBe(1);
    expect(signal?.aborted).toBe(true);
    await expectHttpClosed(port);
    listener.resolve({ close });
    await expect.poll(() => close.mock.calls.length).toBe(1);
  } finally {
    listener.resolve({ close });
    await startup.then(
      (server) => server.stop(),
      () => {},
    );
  }
});

test("ordinary startup registers the jobs supplied after the slot opens", async ({
  databaseUrl,
  orm,
}) => {
  let listening = false;
  const server = await startTestBroccoliServer(databaseUrl, {
    slots: () => ({
      get jobs() {
        return listening
          ? {
              "example.ran": {
                run: () => Promise.resolve(),
                onFailed: () => Promise.reject(new Error("Unexpected terminal failure")),
              },
            }
          : {};
      },
      events: {},
      listen() {
        listening = true;
        return Promise.resolve({ close: () => Promise.resolve() });
      },
    }),
  });
  try {
    expect(await waitForStartup(server)).toEqual({ httpStatus: 200, status: "ready" });
    const jobs = await orm.execute(sql`select name from pgboss.queue where name='example.ran'`);
    expect(jobs.rows).toEqual([{ name: "example.ran" }]);
  } finally {
    await server.stop();
  }
});

test("losing the writer during custom field loading leaves the declaration uncommitted and HTTP closed", async ({
  databaseUrl,
  orm,
}) => {
  const field = sql`select field_id from custom_field_definitions where field_id='example.territory'`;
  expect((await orm.execute(field)).rows).toEqual([]);
  const port = await freePort();
  const lock = await holdStartupTable(databaseUrl, "custom_field_definitions");
  using connections = vi.spyOn(pg.Client.prototype, "connect");
  const startup = startTestBroccoliServer(databaseUrl, {
    port,
    supervisedJobs: {},
    modules: [exampleFieldsModule()],
  });
  void startup.catch(() => {});
  try {
    await lock.waitingPid();
    await expectHttpClosed(port);
    const { rows } = await orm.execute<{ pid: number }>(sql`
      select pid from pg_locks where database=(select oid from pg_database where datname=current_database())
        and locktype='advisory' and classid=0x42524F and objid=0x4C4956 and objsubid=2 and granted`);
    const owner = connections.mock.contexts.find(
      (client) =>
        client instanceof pg.Client && "processID" in client && client.processID === rows[0]?.pid,
    );
    if (!(owner instanceof pg.Client)) throw new Error("Missing writer client");
    const ended = new Promise<void>((resolve) => owner.once("end", resolve));
    await retireWriter(orm);
    await ended;
    await lock.release();
    await expect(startup).rejects.toThrow();
    expect((await orm.execute(field)).rows).toEqual([]);
    await expectHttpClosed(port);
  } finally {
    await lock.release();
    await startup.then(
      (server) => server.stop(),
      () => {},
    );
  }
});

test("ordinary shutdown during custom field loading keeps readiness and jobs closed", async ({
  databaseUrl,
  orm,
}) => {
  const lock = await holdStartupTable(databaseUrl, "custom_field_definitions");
  const closing = Promise.withResolvers<void>();
  const finishClose = Promise.withResolvers<void>();
  const startup = startTestBroccoliServer(databaseUrl, {
    modules: [exampleFieldsModule()],
    slots: () => ({
      jobs: {},
      events: {},
      listen: () =>
        Promise.resolve({
          close: () => {
            closing.resolve();
            return finishClose.promise;
          },
        }),
    }),
  });
  try {
    const server = await startup;
    const loader = await lock.waitingPid();
    const stopping = server.stop();
    await closing.promise;
    await lock.release();
    await expect
      .poll(
        async () =>
          (
            await orm.execute(sql`
      select pid from pg_stat_activity where pid=${loader} and state <> 'idle'`)
          ).rows,
      )
      .toEqual([]);
    expect((await fetchReadiness(server)).httpStatus).toBe(503);
    const jobSchema = sql`select to_regnamespace('pgboss')::text as schema`;
    expect((await orm.execute(jobSchema)).rows).toEqual([{ schema: null }]);
    finishClose.resolve();
    await stopping;
    expect((await orm.execute(jobSchema)).rows).toEqual([{ schema: null }]);
  } finally {
    await lock.release();
    finishClose.resolve();
    await startup.then(
      (server) => server.stop(),
      () => {},
    );
  }
});

test("losing the writer closes the production slot while its startup reads are locked", async ({
  databaseUrl,
  orm,
}) => {
  const [port, slotPort] = await Promise.all([freePort(), freePort()]);
  const sandboxSlots = selfHostedSlots({
    slots: [{ slot: "AGENT", slotFolder: await tempSandboxFolder(), port: slotPort }],
    release: "1.0",
    admission: configuredCandidateAdmission({ mode: "self_hosted" }),
    packages: modulePackageCatalog,
    prepareCommand: [process.execPath, "-e", "process.exit(0)"],
  });
  const opening = Promise.withResolvers<ReturnType<typeof sandboxSlots.slots>>();
  let lock: Awaited<ReturnType<typeof holdStartupTable>> | undefined;
  const startup = startTestBroccoliServer(databaseUrl, {
    port,
    supervisedJobs: {},
    sandboxSlots,
    slots(core) {
      const slot = sandboxSlots.slots(core);
      return {
        ...slot,
        async listen(signal) {
          lock = await holdStartupTable(databaseUrl, "sandbox_runs");
          opening.resolve(slot);
          return slot.listen(signal);
        },
      };
    },
  });
  const rejected = vi.fn();
  void startup.catch(rejected);
  try {
    const slot = await Promise.race([
      opening.promise,
      startup.then(() => {
        throw new Error("Started before the slot opened");
      }),
    ]);
    const initial = await lock!.waitingPid();
    const browser = connect(slotPort, "127.0.0.1");
    try {
      await once(browser, "connect");
    } finally {
      browser.destroy();
    }
    const refresh = slot.events["sandboxes.run_claimed"]!;
    const refreshed = vi.fn();
    const claimed = { slot: "AGENT", runId: "00000000-0000-4000-8000-000000000001" } as const;
    void refresh(claimed).catch(refreshed);
    await lock!.waitingPid(initial);
    await expectHttpClosed(port);
    expect(rejected).not.toHaveBeenCalled();
    expect(refreshed).not.toHaveBeenCalled();
    const deadline = performance.now() + 5_000;
    await retireWriter(orm);
    await expect
      .poll(() => [rejected.mock.calls.length, refreshed.mock.calls.length], {
        interval: 25,
        timeout: Math.max(1, deadline - performance.now()),
      })
      .toEqual([1, 1]);
    await vi.waitFor(() => expectHttpClosed(slotPort), {
      interval: 25,
      timeout: Math.max(1, deadline - performance.now()),
    });
    await expectHttpClosed(port);
    expect(performance.now()).toBeLessThan(deadline);
    const delivered = vi.fn();
    void refresh(claimed).then(
      () => delivered("resolved"),
      (error: unknown) => delivered(error),
    );
    await expect.poll(() => delivered.mock.calls, { timeout: 1_000 }).toEqual([["resolved"]]);
  } finally {
    await lock?.release();
    await startup.then(
      (server) => server.stop(),
      () => {},
    );
  }
});

async function retireWriter(orm: Orm) {
  const { rows } = await orm.execute(sql`
    select pg_terminate_backend(pid, 5000) as retired from pg_locks
    where database=(select oid from pg_database where datname=current_database())
      and locktype='advisory' and classid=0x42524F and objid=0x4C4956 and objsubid=2 and granted`);
  expect(rows).toEqual([{ retired: true }]);
}

async function expectHttpClosed(port: number) {
  await expect(
    fetch(`http://127.0.0.1:${port}/readyz`, { signal: AbortSignal.timeout(2_000) }),
  ).rejects.toMatchObject({ cause: { code: "ECONNREFUSED" } });
}
