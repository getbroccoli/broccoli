import { eq, sql } from "drizzle-orm";
import {
  demoSandbox,
  expect,
  lockWait,
  sandboxRows,
  type SandboxLive,
  sandboxTest as test,
  SYSTEM,
} from "#test/support";
import { ormOf } from "@getbroccoli/sdk/db";
import { createSandboxService } from "../app";
import { sandboxes, sandboxRepository, sandboxRuns } from "../db";
import { buildDigest, sandboxDatabaseName } from "../domain";

test.for(["stop", "update"] as const)(
  "a %s that wins the sandbox lock invalidates a concurrent replacement",
  async (action, { live, orm }) => {
    const { sandboxId, runId } = await live.start();
    const latch = lockWait(orm);
    const first = createSandboxService({
      ...live.dependencies,
      transact: latch.beforeCommit(live.dependencies.transact),
    });
    const winner: Promise<unknown> =
      action === "stop"
        ? first.stop(live.agent, { sandboxId })
        : first.update(live.agent, { sandboxId, packageIds: [] });
    const [won, lost] = await latch.during(winner, () =>
      live.service.start(live.agent, { ...demoSandbox, replaceRunId: runId }),
    );
    expect(won.status).toBe("fulfilled");
    expect(lost).toMatchObject({
      status: "rejected",
      reason: { code: "CONFLICT", message: "The agent slot is busy; stop its sandbox first." },
    });
    expect(await orm.select({ id: sandboxes.id }).from(sandboxes)).toEqual([{ id: sandboxId }]);
    expect(await orm.select().from(sandboxRuns)).toHaveLength(action === "stop" ? 1 : 2);
  },
);

test.for(["reset", "startStored"] as const)(
  "%s keeps the build committed while it waits for the sandbox lock",
  async (action, { live, orm }) => {
    const { sandboxId, runId } = await live.start();
    if (action === "startStored") await live.end(runId);
    const build = { release: "2.0", packages: [] };
    const latch = lockWait(orm);
    const transact = latch.beforeCommit(live.dependencies.transact);
    const change: Promise<unknown> =
      action === "startStored"
        ? transact((tx) => sandboxRepository(tx).setBuild(sandboxId, build, buildDigest(build)))
        : createSandboxService({ ...live.dependencies, release: build.release, transact }).update(
            live.agent,
            { sandboxId, packageIds: [] },
          );
    const [changed, next] = await latch.during(change, () =>
      live.service[action](live.agent, { sandboxId }),
    );
    if (changed.status === "rejected") throw changed.reason;
    if (next.status === "rejected") throw next.reason;
    const runs = sandboxRepository(orm);
    expect((await runs.findRun(next.value.runId))?.build).toEqual(build);
    expect((await runs.find(sandboxId))?.build).toEqual(build);
  },
);

test("a touch committed while idle stop waits preserves the live run", async ({
  live,
  orm,
  transact,
}) => {
  const { sandboxId } = await live.start();
  const old = new Date("2026-01-01T00:00:00Z"),
    now = new Date("2026-01-01T03:00:00Z");
  await orm.update(sandboxes).set({ lastUsedAt: old });
  const runs = await orm.select().from(sandboxRuns);
  const latch = lockWait(orm);
  const touched = transact(async (tx) => {
    await ormOf(tx).update(sandboxes).set({ lastUsedAt: now }).where(eq(sandboxes.id, sandboxId));
    await latch.hold(tx);
  });
  const service = createSandboxService({ ...live.dependencies, clock: () => now });
  const result = await latch.during(touched, () => service.stopIdleRuns(SYSTEM));
  expect(result.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
  expect(await orm.select().from(sandboxRuns)).toEqual(runs);
});

test("retention preserves a sandbox restarted while the sweep waits on its lock", async ({
  live,
  orm,
}) => {
  const { sandboxId, runId } = await live.start();
  await live.prepare(runId);
  const prepared = () => orm.select({ preparedAt: sandboxes.preparedAt }).from(sandboxes);
  const before = await prepared();
  expect(before[0]?.preparedAt).toBeInstanceOf(Date);
  await sandboxRows(await claimDatabase(live, runId), "create table retention_marker(id int)");
  await live.end(runId);
  await orm.update(sandboxes).set({ lastUsedAt: new Date("2000-01-01T00:00:00Z") });
  const latch = lockWait(orm);
  const starting = createSandboxService({
    ...live.dependencies,
    clock: () => new Date("2000-01-01T00:00:00Z"),
    transact: latch.beforeCommit(live.dependencies.transact),
  });
  const [started, swept] = await latch.during(starting.startStored(live.agent, { sandboxId }), () =>
    live.service.deleteUnusedAgentSandboxes(SYSTEM),
  );
  expect(swept.status).toBe("fulfilled");
  if (started.status === "rejected") throw started.reason;
  expect(
    await orm
      .select({ state: sandboxRuns.state })
      .from(sandboxRuns)
      .where(eq(sandboxRuns.id, started.value.runId)),
  ).toEqual([{ state: "PREPARING" }]);
  await live.prepare(started.value.runId);
  expect(await prepared()).toEqual(before);
  expect(
    await sandboxRows(
      await claimDatabase(live, started.value.runId),
      "select to_regclass('retention_marker') as marker",
    ),
  ).toEqual([{ marker: "retention_marker" }]);
});

async function claimDatabase(live: SandboxLive, runId: string) {
  const run = await live.control.claim(SYSTEM, "AGENT");
  expect(run?.id).toBe(runId);
  const secrets = await live.control.readRunSecrets(SYSTEM, run!.credential);
  return secrets!.databaseUrl;
}

test("an update during prepare leaves the ended run unclaimable", async ({ live, orm }) => {
  const { sandboxId, runId } = await live.start();
  const entered = Promise.withResolvers<void>(),
    finish = Promise.withResolvers<void>();
  const service = createSandboxService({
    ...live.dependencies,
    prepareLauncher: {
      run: async () => {
        entered.resolve();
        await finish.promise;
        return { code: 0, signal: null };
      },
    },
  });
  const preparing = service.prepareRun(SYSTEM, runId);
  try {
    await Promise.race([
      entered.promise,
      preparing.then(() => {
        throw new Error("Prepare already finished");
      }),
    ]);
    await live.service.update(live.agent, { sandboxId, packageIds: [] });
  } finally {
    finish.resolve();
    await preparing;
  }
  expect(await live.control.claim(SYSTEM, "AGENT")).toBeNull();
  expect(
    await orm
      .select({ state: sandboxRuns.state, reason: sandboxRuns.endReason })
      .from(sandboxRuns)
      .where(eq(sandboxRuns.id, runId)),
  ).toEqual([{ state: "ENDED", reason: "SLOT_TAKEN" }]);
  expect(await orm.select({ preparedAt: sandboxes.preparedAt }).from(sandboxes)).toEqual([
    { preparedAt: null },
  ]);
});

test.for(["delete", "retention"] as const)(
  "a restart after the first %s commit sees the committed sandbox state",
  async (action, { live, orm }) => {
    const { sandboxId, runId } = await live.start();
    await live.prepare(runId);
    if (action === "retention") {
      await live.end(runId);
      await orm.update(sandboxes).set({ lastUsedAt: new Date("2000-01-01T00:00:00Z") });
    }
    const committed = Promise.withResolvers<void>(),
      restarted = Promise.withResolvers<void>();
    let first = true;
    const deleting = createSandboxService({
      ...live.dependencies,
      transact: async (work) => {
        const value = await live.dependencies.transact(work);
        if (first) {
          first = false;
          committed.resolve();
          await restarted.promise;
        }
        return value;
      },
    });
    const pending =
      action === "delete"
        ? deleting.delete(live.owner, { sandboxId })
        : deleting.deleteUnusedAgentSandboxes(SYSTEM);
    try {
      await Promise.race([
        committed.promise,
        pending.then(() => {
          throw new Error("Deletion already finished");
        }),
      ]);
      const restart = live.service.startStored(live.agent, { sandboxId });
      if (action === "retention")
        await expect(restart).rejects.toMatchObject({ code: "NOT_FOUND" });
      else await restart;
    } finally {
      restarted.resolve();
      if (action === "retention") await pending;
      else
        await expect(pending).rejects.toMatchObject({
          code: "CONFLICT",
          message: "This sandbox is running again; stop it first.",
        });
    }
    expect(await orm.select({ id: sandboxes.id }).from(sandboxes)).toEqual(
      action === "retention" ? [] : [{ id: sandboxId }],
    );
    expect(
      (
        await orm.execute(
          sql`select datname from pg_database where datname=${sandboxDatabaseName(sandboxId)}`,
        )
      ).rows,
    ).toHaveLength(action === "retention" ? 0 : 1);
  },
);

test.for(["interrupted after commit", "failed drop"] as const)(
  "an owner retries deletion after %s",
  async (failure, { live, orm }) => {
    const { sandboxId, runId } = await live.start();
    await live.prepare(runId);
    const error = new Error(failure);
    const dependencies = live.dependencies;
    const service = createSandboxService({
      ...dependencies,
      ...(failure === "failed drop"
        ? {
            databases: { ...dependencies.databases, drop: () => Promise.reject(error) },
          }
        : {
            transact: async (work) => {
              await dependencies.transact(work);
              throw error;
            },
          }),
    });
    await expect(service.delete(live.owner, { sandboxId })).rejects.toBe(error);
    expect(await orm.select({ preparedAt: sandboxes.preparedAt }).from(sandboxes)).toEqual([
      { preparedAt: null },
    ]);
    expect(await orm.select({ state: sandboxRuns.state }).from(sandboxRuns)).toEqual([
      { state: "ENDED" },
    ]);
    await live.service.delete(live.owner, { sandboxId });
    await live.service.endLogin(SYSTEM, sandboxId);
    expect(await orm.select().from(sandboxes)).toEqual([]);
    expect(await orm.select().from(sandboxRuns)).toEqual([]);
    expect(
      (
        await orm.execute(
          sql`select datname from pg_database where datname=${sandboxDatabaseName(sandboxId)}`,
        )
      ).rows,
    ).toEqual([]);
  },
);

test.for(["update", "replacement"] as const)(
  "a ready report waiting on a concurrent %s cannot change either run",
  async (action, { live, orm }) => {
    const { sandboxId, runId } = await live.start();
    await live.prepare(runId);
    const old = await live.control.claim(SYSTEM, "AGENT");
    const latch = lockWait(orm);
    const service = createSandboxService({
      ...live.dependencies,
      transact: latch.beforeCommit(live.dependencies.transact),
    });
    const change =
      action === "update"
        ? service.update(live.agent, { sandboxId, packageIds: [] })
        : service.start(live.agent, { ...demoSandbox, replaceRunId: runId });
    const [next, report] = await latch.during(change, () =>
      live.control.reportRunState(SYSTEM, old!.credential, {
        state: "READY",
        journals: [{ journal: "core", applied: 1 }],
      }),
    );
    if (next.status === "rejected") throw next.reason;
    expect(report).toEqual({ status: "fulfilled", value: false });
    const state = (id: string) =>
      orm
        .select({ state: sandboxRuns.state, migrations: sandboxRuns.migrations })
        .from(sandboxRuns)
        .where(eq(sandboxRuns.id, id));
    expect(await state(runId)).toEqual([{ state: "ENDED", migrations: null }]);
    expect(await state(next.value.runId)).toEqual([{ state: "PREPARING", migrations: null }]);
  },
);
