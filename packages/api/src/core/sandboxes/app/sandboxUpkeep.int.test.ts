import { eq, sql } from "drizzle-orm";
import {
  claimFreshPackageRun,
  confirmedBuild,
  configuredCandidateAdmission,
  demoSandbox,
  expect,
  lockWait,
  type SandboxLive,
  sandboxTest as test,
  seedBuildApproval,
  SYSTEM,
  testLiveImage,
} from "#test/support";
import { createSandboxService, createSlotControlService } from "../app";
import { sandboxRepository, sandboxes, sandboxRuns } from "../db";
import { sandboxDatabaseName } from "../domain";
import { createBuildApprovals } from "./buildApprovals";

const now = new Date("2026-01-15T10:00:00Z");
const minute = 60_000;
const day = 1440 * minute;
const admitsPackages = configuredCandidateAdmission({
  mode: "self_hosted",
  publicUrl: "https://live.test",
  agentSandboxRunUrl: "https://*.pages.dev",
});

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

test.for(["live", "recent", "exactly seven days"] as const)(
  "retention keeps a %s sandbox",
  async (kind, { live, orm }) => {
    const { sandboxId, runId } = await live.start();
    if (kind !== "live") await live.end(runId);
    const age =
      kind === "recent" ? 6 * day : kind === "exactly seven days" ? 7 * day : 7 * day + minute;
    await orm
      .update(sandboxes)
      .set({ lastUsedAt: new Date(+now - age) })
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

test("follows a newly released build with the same packages and ready mark", async ({
  live,
  orm,
}) => {
  const { claim, service, receipt } = await previewBeforeRelease(live);
  const release = await seedBuildApproval(orm, claim.build.packages, confirmedBuild());

  await service.followLive(SYSTEM);

  const run = await sandboxRepository(orm).findLiveRun(claim.sandboxId);
  expect(run?.id).not.toBe(claim.id);
  expect(run).toMatchObject({
    baseReleasedBuildId: release.id,
    baseBuildDigest: release.buildDigest,
    build: claim.build,
  });
  expect(await sandboxRepository(orm).find(claim.sandboxId)).toMatchObject({
    readyDigest: receipt.buildDigest,
  });
});

test("restarts a ready preview on a new Broccoli image when its runner asks first", async ({
  live,
  orm,
}) => {
  const { claim } = await previewBeforeRelease(live);
  const updated = { ...live.dependencies, releaseIdentity: "sha256:" + "2".repeat(64) };

  const claimed = await createSlotControlService(updated).claim(
    SYSTEM,
    "AGENT",
    updated.releaseIdentity,
  );
  await createSandboxService({ ...updated, admission: admitsPackages }).followLive(SYSTEM);

  expect(claimed).toBeNull();
  const run = await sandboxRepository(orm).findLiveRun(claim.sandboxId);
  expect(run).toMatchObject({
    state: "PREPARING",
    build: { ...claim.build, releaseIdentity: updated.releaseIdentity },
  });
});

test("keeps a running preview when its live baseline is unknown", async ({ live, orm }) => {
  const { sandboxId, runId } = await live.start();
  const repository = sandboxRepository(orm);
  expect(await repository.findLiveRun(sandboxId)).toMatchObject({ baseBuildDigest: null });

  await live.service.followLive(SYSTEM);
  await live.service.followLive(SYSTEM);

  expect(await repository.findLiveRun(sandboxId)).toMatchObject({ id: runId });
});

test("restarts a preview ended by undo when its baseline already matches live", async ({
  live,
  orm,
}) => {
  const restored = await seedBuildApproval(orm, [], confirmedBuild());
  const { claim, service } = await previewBeforeRelease(live);
  const repository = sandboxRepository(orm);
  const baseline = {
    baseReleasedBuildId: restored.id,
    baseBuildDigest: restored.buildDigest,
  };
  expect(await repository.findLiveRun(claim.sandboxId)).toMatchObject(baseline);
  await live.end(claim.id);
  await orm
    .update(sandboxRuns)
    .set({ endReason: "LIVE_REVERTED" })
    .where(eq(sandboxRuns.id, claim.id));

  await service.followLive(SYSTEM);

  expect(await repository.findLiveRun(claim.sandboxId)).toMatchObject({
    state: "PREPARING",
    ...baseline,
    build: claim.build,
  });
});

test("leaves a stopped preview stopped when live changes", async ({ live, orm }) => {
  const { claim, service } = await previewBeforeRelease(live);
  await live.end(claim.id);
  await seedBuildApproval(orm, claim.build.packages, confirmedBuild());

  await service.followLive(SYSTEM);

  expect(await sandboxRepository(orm).findLiveRun(claim.sandboxId)).toBeNull();
});

test("restarts a stopped preview on the current live release when the owner tries it", async ({
  live,
  orm,
}) => {
  const { claim, service, control } = await previewBeforeRelease(live);
  const { sandboxId } = claim;
  const { releaseIdentity } = testLiveImage;
  const approvals = createBuildApprovals({ ...live.dependencies, ...testLiveImage });
  await service.stop(live.owner, { sandboxId });
  await seedBuildApproval(orm, claim.build.packages, confirmedBuild());

  const { runId } = await service.startStored(live.owner, { sandboxId });
  await service.prepareRun(SYSTEM, runId);
  const restarted = await control.claim(SYSTEM, "AGENT", releaseIdentity);
  expect(restarted?.id).toBe(runId);
  await control.reportRunState(SYSTEM, restarted!.credential, { state: "READY", releaseIdentity });

  expect(await approvals.previewFacts(live.owner, sandboxId)).toMatchObject({
    runId,
    state: "PREVIEW_SAME_AS_LIVE",
  });
});

test("leaves the run created by a concurrent agent update in place", async ({ live, orm }) => {
  const { claim, service } = await previewBeforeRelease(live);
  await seedBuildApproval(orm, claim.build.packages, confirmedBuild());
  const followLive = service.followLive.bind(service);
  const wait = lockWait(orm);
  const updating = createSandboxService({
    ...live.dependencies,
    ...testLiveImage,
    admission: admitsPackages,
    transact: wait.beforeCommit(live.dependencies.transact),
  });
  const update = updating.update(live.agent, { sandboxId: claim.sandboxId, packageIds: [] });

  const [, follow] = await wait.during(update, () => followLive(SYSTEM));

  const { runId } = await update;
  expect(follow.status).toBe("fulfilled");
  expect(await sandboxRepository(orm).findLiveRun(claim.sandboxId)).toMatchObject({ id: runId });
});

async function previewBeforeRelease(live: SandboxLive) {
  const preview = await claimFreshPackageRun(live, testLiveImage.releaseIdentity);
  const { service, claim, control, receipt } = preview;
  await control.acknowledgeMigration(SYSTEM, claim.credential, receipt);
  await control.reportRunState(SYSTEM, claim.credential, {
    state: "READY",
    releaseIdentity: testLiveImage.releaseIdentity,
  });
  await live.dependencies.transact((tx) =>
    service.requestReview(live.agent, tx, { sandboxId: claim.sandboxId }),
  );
  return preview;
}
