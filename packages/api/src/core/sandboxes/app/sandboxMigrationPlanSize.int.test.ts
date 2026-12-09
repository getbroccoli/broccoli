import { sql } from "drizzle-orm";
import { vi } from "vitest";
import {
  configuredCandidateAdmission,
  createSandboxService,
  demoSandbox,
  expect,
  lockWait,
  migrationPackage,
  prepareClaimedPackageMigrations,
  sandboxTest as test,
  storedCandidate,
  SYSTEM,
  type SandboxLive,
} from "#test/support";
import { sandboxRepository, sandboxRuns } from "../db";
import { PUBLIC_SUFFIX_SITES } from "../domain";
import { createBuildApprovals } from "./buildApprovals";
import { createSlotControlService } from "./slotControlService";

const releaseIdentity = "sha256:" + "1".repeat(64);
const runHosts = {
  liveUrl: "https://live.test",
  runUrl: "https://*.pages.dev",
  sites: PUBLIC_SUFFIX_SITES,
  sharedSite: false,
};

test("Reset preserves the READY sandbox one byte over budget and accepts its exact inherited plan size", async ({
  live,
  orm,
}) => {
  const first = migrationPackage("acme.first");
  const second = migrationPackage("acme.second", "none");
  const plan = prepareClaimedPackageMigrations([first, second]);
  expect(plan).toHaveLength(2);
  const bytes = Buffer.byteLength(JSON.stringify(plan), "utf8");
  const storedFirst = await storedCandidate(live, first);
  const storedSecond = await storedCandidate(live, second);
  const service = serviceWithLimit(live, bytes);
  const { sandboxId, runId } = await service.start(live.agent, {
    ...demoSandbox,
    packageIds: [storedSecond.id, storedFirst.id],
  });
  await service.prepareRun(SYSTEM, runId);
  const status = () => service.status(live.agent, { sandboxId });
  expect((await status()).sandboxes[0]).toMatchObject({
    build: { packages: [{ digest: first.digest }, { digest: second.digest }] },
    run: { runId, state: "RELEASING" },
  });

  await service.stop(live.owner, { sandboxId });
  const limited = serviceWithLimit(live, bytes - 1);
  const reused = await limited.startStored(live.agent, { sandboxId });
  await limited.prepareRun(SYSTEM, reused.runId);
  expect((await status()).sandboxes[0]?.run).toMatchObject({
    runId: reused.runId,
    state: "RELEASING",
  });

  const control = slotControl(live);
  const claim = await control.claim(SYSTEM, "AGENT", releaseIdentity);
  expect(claim?.id).toBe(reused.runId);
  expect(
    await control.reportRunState(SYSTEM, claim!.credential, { state: "READY", releaseIdentity }),
  ).toBe(true);
  const stored = sandboxRepository(orm);
  const preparedAt = (await stored.find(sandboxId))!.preparedAt;
  expect(preparedAt).toBeInstanceOf(Date);
  const jobs = () => orm.execute(sql`select id from pgboss.job order by id`).then((r) => r.rows);
  const queued = await jobs();

  await expect(limited.reset(live.agent, { sandboxId })).rejects.toMatchObject({
    code: "CONFLICT",
    message: expect.stringMatching(
      /reduce the migration SQL or select fewer module packages/i,
    ) as string,
  });
  expect(await control.readRunState(SYSTEM, claim!.credential)).toEqual({ state: "READY" });
  expect((await stored.find(sandboxId))?.preparedAt).toEqual(preparedAt);
  expect(await orm.$count(sandboxRuns)).toBe(2);
  expect(await jobs()).toEqual(queued);

  const reset = await service.reset(live.agent, { sandboxId });
  expect(reset.runId).not.toBe(reused.runId);
  await service.prepareRun(SYSTEM, reset.runId);
  expect((await status()).sandboxes[0]).toMatchObject({
    build: { packages: [{ digest: first.digest }, { digest: second.digest }] },
    run: { runId: reset.runId, state: "RELEASING" },
  });
});

test("Reset refuses the over-budget build an update commits while Reset waits for the sandbox lock", async ({
  live,
  orm,
}) => {
  const first = migrationPackage("acme.first", "none");
  const limit = Buffer.byteLength(JSON.stringify(prepareClaimedPackageMigrations([first])));
  const original = await storedCandidate(live, first);
  const added = await storedCandidate(live, migrationPackage("acme.second"));
  const service = serviceWithLimit(live, limit);
  const { sandboxId, runId } = await service.start(live.agent, {
    ...demoSandbox,
    packageIds: [original.id],
  });
  await service.prepareRun(SYSTEM, runId);
  const runs = sandboxRepository(orm);
  const preparedAt = (await runs.find(sandboxId))!.preparedAt;
  expect(preparedAt).toBeInstanceOf(Date);

  const { databases, jobs, packages, transact } = live.dependencies;
  using inspection = vi.spyOn(packages, "inspectFreshBuild");
  using enqueue = vi.spyOn(jobs, "send");
  using drop = vi.spyOn(databases, "drop");
  using create = vi.spyOn(databases, "create");
  using login = vi.spyOn(databases, "allowLogin");
  const latch = lockWait(orm);
  const updater = serviceWithLimit(live, limit, latch.beforeCommit(transact));
  const [winner, reset] = await latch.during(
    updater.update(live.agent, { sandboxId, packageIds: [added.id, original.id] }),
    () => {
      // The update has already enqueued its work and still holds the sandbox lock.
      enqueue.mockClear();
      return service.reset(live.agent, { sandboxId });
    },
  );
  if (winner.status === "rejected") throw winner.reason;
  expect(reset).toMatchObject({
    status: "rejected",
    reason: {
      code: "CONFLICT",
      message: expect.stringMatching(
        /reduce the migration SQL or select fewer module packages/i,
      ) as string,
    },
  });
  const digests = [original.digest, added.digest];
  expect(inspection.mock.calls.map(([, build]) => build.packages)).toEqual([
    [original.digest],
    digests,
  ]);
  expect(await runs.find(sandboxId)).toMatchObject({ preparedAt, build: { packages: digests } });
  expect(await runs.findLiveRun(sandboxId)).toMatchObject({
    id: winner.value.runId,
    state: "PREPARING",
    build: { packages: digests },
  });
  expect(await orm.$count(sandboxRuns)).toBe(2);
  expect(enqueue).not.toHaveBeenCalled();
  expect(drop).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
  expect(login).not.toHaveBeenCalled();
});

test("a new Start defers an oversized plan refusal to preparation before opening the database", async ({
  live,
}) => {
  const pkg = await storedCandidate(live, migrationPackage("acme.first"));
  const service = serviceWithLimit(live, 1);
  const { databases, prepareLauncher } = live.dependencies;
  const drop = vi.spyOn(databases, "drop");
  const create = vi.spyOn(databases, "create");
  const login = vi.spyOn(databases, "allowLogin");
  const launch = vi.spyOn(prepareLauncher, "run");
  const { sandboxId, runId, state } = await service.start(live.agent, {
    ...demoSandbox,
    packageIds: [pkg.id],
  });
  expect(state).toBe("PREPARING");
  await service.prepareRun(SYSTEM, runId);

  const sandbox = (await service.status(live.agent, { sandboxId })).sandboxes[0];
  expect(sandbox).toMatchObject({
    build: { packages: [{ digest: pkg.digest }] },
    run: { runId, state: "FAILED", migrations: { releaseStep: "START_FAILED" } },
  });
  expect(sandbox?.run?.guidance).toMatch(/migration/i);
  expect(sandbox?.run?.guidance).toMatch(/smaller|fewer|reduce|shorten|split/i);
  expect(drop).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
  expect(login).not.toHaveBeenCalled();
  expect(launch).not.toHaveBeenCalled();
});

test.for(["no packages", "legacy package last"] as const)(
  "a fresh build with %s can prepare below the smallest encoded plan size",
  async (kind, { live }) => {
    const packageIds: string[] = [];
    if (kind === "legacy package last") {
      const first = await storedCandidate(live, migrationPackage("acme.first"));
      const last = await storedCandidate(live, migrationPackage("acme.last", "legacy"));
      packageIds.push(first.id, last.id);
    }
    const service = serviceWithLimit(live, 1);
    const { sandboxId, runId } = await service.start(live.agent, { ...demoSandbox, packageIds });
    await service.prepareRun(SYSTEM, runId);
    const [sandbox] = (await service.status(live.agent, { sandboxId })).sandboxes;
    expect(sandbox?.run).toMatchObject({
      runId,
      state: "RELEASING",
      guidance: null,
    });
    if (kind === "no packages") return;

    const control = slotControl(live);
    const first = await control.claim(SYSTEM, "AGENT", releaseIdentity);
    expect(first?.id).toBe(runId);
    expect(first!.migrationWitness).toBeUndefined();
    const next = await control.claim(SYSTEM, "AGENT", releaseIdentity);
    expect(next?.id).toBe(runId);
    expect(next!.credential).not.toBe(first!.credential);
    expect(next!.migrationWitness).toBeUndefined();
    expect(await control.readRunState(SYSTEM, first!.credential)).toBeNull();
    expect(
      await control.reportRunState(SYSTEM, next!.credential, { state: "READY", releaseIdentity }),
    ).toBe(true);
    const approvals = createBuildApprovals({ ...live.dependencies, releaseIdentity });
    await expect(
      approvals.approveBuild(live.owner, { sandboxId, runId, buildDigest: sandbox!.buildDigest }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message:
        "This run has no trusted package migration evidence. Start a new sandbox test with packages that declare their migrations.",
    });
  },
);

function serviceWithLimit(
  live: SandboxLive,
  migrationPlanSizeLimit: number,
  transact = live.dependencies.transact,
) {
  return createSandboxService({
    ...live.dependencies,
    transact,
    releaseIdentity,
    migrationPlanSizeLimit,
    admission: configuredCandidateAdmission({
      mode: "self_hosted",
      publicUrl: runHosts.liveUrl,
      agentSandboxRunUrl: runHosts.runUrl,
    }),
  });
}

function slotControl(live: SandboxLive) {
  return createSlotControlService({ ...live.dependencies, releaseIdentity, runHosts });
}
