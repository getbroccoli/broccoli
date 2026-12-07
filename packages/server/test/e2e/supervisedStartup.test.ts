import { sql, type Orm } from "@broccoli/sdk/db";
import { expect, vi } from "vitest";

import {
  freePort,
  holdMigrationLock,
  startTestBroccoliServer,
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
