import { eq, sql } from "drizzle-orm";
import { demoSandbox, expect, sandboxTest as test, SYSTEM } from "#test/support";
import { createSandboxService } from "../app";
import { sandboxes, sandboxRuns } from "../db";
import { sandboxDatabaseName } from "../domain";

const now = new Date("2026-01-15T10:00:00Z");
const minute = 60_000;
const day = 1440 * minute;

test("stops a run unused for over two hours once", async ({ live, orm }) => {
  const started = new Date(+now - 121 * minute);
  let clock = started;
  const service = createSandboxService({ ...live.dependencies, clock: () => clock });
  const { sandboxId, runId } = await service.start(live.agent, demoSandbox);
  clock = now;
  await service.stopIdleRuns(SYSTEM);
  const runs = await orm.select().from(sandboxRuns);
  expect(runs).toMatchObject([{ id: runId, state: "ENDED", endReason: "IDLE", endedAt: now }]);
  await service.stopIdleRuns(SYSTEM);
  expect(await orm.select().from(sandboxRuns)).toEqual(runs);
  expect(
    (await orm.execute(sql`select data from pgboss.job where name='sandboxes.endLogin'`)).rows,
  ).toEqual([{ data: { sandboxId } }]);
});

test.for([119, 120])("keeps a run used %i minutes ago", async (minutes, { live, orm }) => {
  const { sandboxId } = await live.start();
  await orm
    .update(sandboxes)
    .set({ lastUsedAt: new Date(+now - minutes * minute) })
    .where(eq(sandboxes.id, sandboxId));
  const service = createSandboxService({ ...live.dependencies, clock: () => now });
  const runs = await orm.select().from(sandboxRuns);
  await service.stopIdleRuns(SYSTEM);
  expect(await orm.select().from(sandboxRuns)).toEqual(runs);
});

test.for(["status", "touchSlot"] as const)(
  "%s moves the live sandbox's last use forward only",
  async (action, { live, orm }) => {
    let clock = new Date(+now - minute);
    const service = createSandboxService({ ...live.dependencies, clock: () => clock });
    const { sandboxId } = await service.start(live.agent, demoSandbox);
    const touch = () =>
      action === "status"
        ? service.status(live.agent, { sandboxId })
        : service.touchSlot(SYSTEM, "AGENT");
    const saved = () => orm.select({ at: sandboxes.lastUsedAt }).from(sandboxes);
    clock = now;
    await touch();
    expect(await saved()).toEqual([{ at: now }]);
    clock = new Date(+now - 1);
    await touch();
    expect(await saved()).toEqual([{ at: now }]);
  },
);

test("retention removes an unused agent sandbox, its runs and database", async ({ live, orm }) => {
  const { sandboxId, runId } = await live.start();
  await live.prepare(runId);
  await live.end(runId);
  await orm
    .update(sandboxes)
    .set({ lastUsedAt: new Date(+now - 7 * day - minute) })
    .where(eq(sandboxes.id, sandboxId));
  const database = () =>
    orm
      .execute(sql`select datname from pg_database where datname=${sandboxDatabaseName(sandboxId)}`)
      .then((r) => r.rows);
  expect(await database()).toHaveLength(1);
  const service = createSandboxService({ ...live.dependencies, clock: () => now });
  await service.deleteUnusedAgentSandboxes(SYSTEM);
  await service.deleteUnusedAgentSandboxes(SYSTEM);
  expect(await database()).toEqual([]);
  expect(await orm.select().from(sandboxes)).toEqual([]);
  expect(await orm.select().from(sandboxRuns)).toEqual([]);
  await service.endLogin(SYSTEM, sandboxId);
});

test.for(["live", "recent", "people", "exactly seven days"] as const)(
  "retention keeps a %s sandbox",
  async (kind, { live, orm }) => {
    const { sandboxId, runId } = await live.start();
    if (kind !== "live") await live.end(runId);
    const age =
      kind === "recent" ? 6 * day : kind === "exactly seven days" ? 7 * day : 7 * day + minute;
    await orm
      .update(sandboxes)
      .set({ lastUsedAt: new Date(+now - age), slot: kind === "people" ? "PEOPLE" : "AGENT" })
      .where(eq(sandboxes.id, sandboxId));
    const before = await orm.select().from(sandboxes);
    const runs = await orm.select().from(sandboxRuns);
    await createSandboxService({
      ...live.dependencies,
      clock: () => now,
    }).deleteUnusedAgentSandboxes(SYSTEM);
    expect(await orm.select().from(sandboxes)).toEqual(before);
    expect(await orm.select().from(sandboxRuns)).toEqual(runs);
  },
);

test.for(["stopIdleRuns", "deleteUnusedAgentSandboxes", "touchSlot"] as const)(
  "%s requires the system context",
  async (action, { live }) => {
    await expect(live.service[action](live.owner, "AGENT")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  },
);

test.for(["READY", "RELEASING"] as const)(
  "fails an oversized %s run, queues its login to end and preserves its database",
  async (state, { live, orm }) => {
    const { runId, sandboxId } = await live.start();
    await live.prepare(runId);
    if (state === "READY") {
      const run = await live.control.claim(SYSTEM, "AGENT");
      await live.control.reportRunState(SYSTEM, run!.credential, { state });
    }
    const service = createSandboxService({ ...live.dependencies, sizeLimit: 1 });
    await service.checkSizes(SYSTEM);
    expect(await orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, runId))).toMatchObject([
      { state: "FAILED", endReason: "FAILED" },
    ]);
    expect(
      (
        await orm.execute(
          sql`select data from pgboss.job where name='sandboxes.endLogin' and data->>'sandboxId'=${sandboxId}`,
        )
      ).rows,
    ).toEqual([{ data: { sandboxId } }]);
    expect(await live.dependencies.databases.sizeBytes(sandboxId)).toBeGreaterThan(1);
  },
);

test("leaves a preparing run alone even when its database is oversized", async ({ live, orm }) => {
  const { runId, sandboxId } = await live.start();
  await live.dependencies.databases.create(sandboxId, "fixture-password");
  await createSandboxService({ ...live.dependencies, sizeLimit: 1 }).checkSizes(SYSTEM);
  expect(await orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, runId))).toMatchObject([
    { state: "PREPARING", endedAt: null },
  ]);
});
