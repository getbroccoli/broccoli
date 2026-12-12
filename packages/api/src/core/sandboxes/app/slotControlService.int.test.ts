import { eq } from "drizzle-orm";
import {
  availableReleaseCapability,
  claimFreshPackageRun,
  expect,
  sandboxTest as test,
  startPackageRun,
  SYSTEM,
} from "#test/support";
import { createBuildApprovals, createSlotControlService } from "../app";
import { sandboxRepository, sandboxRuns } from "../db";
import { PUBLIC_SUFFIX_SITES } from "../domain";

const image = "sha256:1111111111111111111111111111111111111111111111111111111111111111";
const otherImage = "sha256:2222222222222222222222222222222222222222222222222222222222222222";
const sharedRunHosts = {
  runUrl: "https://*.sandboxes.dev.broccoli.hr",
  liveUrl: "https://live.test",
  sites: PUBLIC_SUFFIX_SITES,
};

test("claims a run on its own configured host", async ({ live }) => {
  const { runId } = await live.start();
  await live.prepare(runId);
  const control = createSlotControlService({
    ...live.dependencies,
    runHosts: {
      runUrl: "https://*.pages.dev:8443",
      liveUrl: "https://live.test",
      sites: PUBLIC_SUFFIX_SITES,
      sharedSite: false,
    },
  });
  expect(await control.claim(SYSTEM, "AGENT")).toMatchObject({
    id: runId,
    origin: `https://${runId}.pages.dev:8443`,
    ownSite: true,
  });
});

test("claims a port-mode run without a dedicated origin", async ({ live }) => {
  const { runId } = await live.start();
  await live.prepare(runId);
  expect(await live.control.claim(SYSTEM, "AGENT")).toMatchObject({
    id: runId,
    origin: null,
    ownSite: false,
    purpose: "SERVE",
  });
});

test("fails the run when the generated host would share a site", async ({ live, orm }) => {
  const { runId } = await live.start();
  await live.prepare(runId);
  const control = createSlotControlService({
    ...live.dependencies,
    runHosts: {
      runUrl: "https://*.acme.pages.dev",
      liveUrl: "https://live.test",
      sites: PUBLIC_SUFFIX_SITES,
      sharedSite: false,
    },
  });
  expect(await control.claim(SYSTEM, "AGENT")).toBeNull();
  expect(await orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, runId))).toMatchObject([
    { state: "FAILED", endReason: "FAILED" },
  ]);
});

test("claims a run on its host under a shared site when runs may share one", async ({ live }) => {
  const { runId } = await live.start();
  await live.prepare(runId);
  const control = createSlotControlService({
    ...live.dependencies,
    runHosts: { ...sharedRunHosts, sharedSite: true },
  });
  expect(await control.claim(SYSTEM, "AGENT")).toMatchObject({
    id: runId,
    origin: `https://${runId}.sandboxes.dev.broccoli.hr`,
    ownSite: true,
  });
});

test.for([
  ["runs may not share a site", { ...sharedRunHosts, sharedSite: false }],
  [
    "the shared site is live's",
    { ...sharedRunHosts, liveUrl: "https://live.broccoli.hr", sharedSite: true },
  ],
] as const)("fails a run on a shared site when %s", async ([, runHosts], { live, orm }) => {
  const { runId } = await live.start();
  await live.prepare(runId);
  const control = createSlotControlService({ ...live.dependencies, runHosts });
  expect(await control.claim(SYSTEM, "AGENT")).toBeNull();
  expect(await orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, runId))).toMatchObject([
    { state: "FAILED", endReason: "FAILED" },
  ]);
});

test("reports combined app menu warnings on a ready run", async ({ live }) => {
  const { control, claim, receipt, service } = await claimFreshPackageRun(live, image);
  await control.acknowledgeMigration(SYSTEM, claim.credential, receipt);
  const expectedWarnings = [
    { code: "APP_MENU_LABEL_REPEATED", moduleId: "acme.issues", path: "/issues" },
    { code: "APP_MENU_ICON_REPEATED", moduleId: "acme.issues", path: "/issues" },
    { code: "APP_MENU_LABEL_REPEATED", moduleId: "acme.fleet", path: "/fleet" },
    { code: "APP_MENU_ICON_REPEATED", moduleId: "acme.fleet", path: "/fleet" },
    { code: "APP_MENU_ICON_MISSING", moduleId: "acme.notes", path: "/notes" },
  ] as const;
  const warnings = [...expectedWarnings];

  await control.reportRunState(SYSTEM, claim.credential, {
    state: "READY",
    releaseIdentity: image,
    journals: [{ journal: "core", applied: 2 }],
    warnings,
  });
  const {
    sandboxes: [status],
  } = await service.status(live.agent, { sandboxId: claim.sandboxId });

  expect(status?.run).toMatchObject({
    state: "READY",
    migrations: { releaseStep: "APPLIED", warnings: expectedWarnings },
  });
});

test("refuses a receipt for different run facts", async ({ live, orm }) => {
  const { control, claim, receipt } = await claimFreshPackageRun(live, image);
  const runs = sandboxRepository(orm);
  const before = (await runs.findRun(receipt.runId))!.migrationWitness;
  expect(before).toMatchObject({ formatVersion: 1, state: "CLAIMED", ...claim.migrationWitness });
  for (const change of [
    { runId: "00000000-0000-4000-8000-000000000001" },
    { preparationGeneration: "00000000-0000-4000-8000-000000000002" },
    { launchGeneration: "2".repeat(64) },
    { buildDigest: otherImage },
    { releaseIdentity: otherImage },
  ]) {
    expect(
      await control.acknowledgeMigration(SYSTEM, claim.credential, { ...receipt, ...change }),
    ).toBe(false);
  }
  expect((await runs.findRun(receipt.runId))!.migrationWitness).toEqual(before);
});

test.for(["before ACK", "after ACK"])(
  "an interrupted first fresh claim cannot hand over the run on retry, and a restart starts fresh (%s)",
  async (stage, { live }) => {
    const { control, claim, receipt, service } = await claimFreshPackageRun(live, image);
    const { sandboxId } = claim;
    if (stage === "after ACK") {
      expect(await control.acknowledgeMigration(SYSTEM, claim.credential, receipt)).toBe(true);
    }

    expect(await control.claim(SYSTEM, "AGENT", image)).toBeNull();
    expect(await control.readRunSecrets(SYSTEM, claim.credential)).toBeNull();
    expect(await control.acknowledgeMigration(SYSTEM, claim.credential, receipt)).toBe(false);
    expect(await control.claim(SYSTEM, "AGENT", image)).toBeNull();
    expect((await service.status(live.agent, { sandboxId })).sandboxes[0]?.run).toMatchObject({
      runId: claim.id,
      state: "FAILED",
      migrations: { releaseStep: "START_FAILED" },
    });
    const restarted = await service.startStored(live.agent, { sandboxId });
    expect(restarted).toMatchObject({ sandboxId, state: "PREPARING" });
    expect(restarted.runId).not.toBe(claim.id);
  },
);

test.for(["legacy", "acknowledged"] as const)(
  "a %s READY run can be reclaimed for browsing only",
  async (kind, { live }) => {
    const { control, claim, receipt } = await claimFreshPackageRun(live, image);
    if (kind === "acknowledged") {
      expect(await control.acknowledgeMigration(SYSTEM, claim.credential, receipt)).toBe(true);
    }
    const ready = { state: "READY", releaseIdentity: image } as const;
    expect(await control.reportRunState(SYSTEM, claim.credential, ready)).toBe(true);

    const next = await control.claim(SYSTEM, "AGENT", image);
    expect(next?.id).toBe(claim.id);
    expect(next!.credential).not.toBe(claim.credential);
    expect(next!.migrationWitness).toBeUndefined();
    expect(await control.acknowledgeMigration(SYSTEM, next!.credential, receipt)).toBe(false);
    expect(await control.readRunSecrets(SYSTEM, next!.credential)).not.toBeNull();
    expect(await control.reportRunState(SYSTEM, next!.credential, ready)).toBe(true);
    const approvals = createBuildApprovals({
      ...live.dependencies,
      releaseIdentity: image,
      releaseCapability: availableReleaseCapability(live.dependencies.transact),
    });
    await expect(
      approvals.publishVersion(live.owner, {
        sandboxId: claim.sandboxId,
        runId: claim.id,
        buildDigest: receipt.buildDigest,
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message:
        "This run has no trusted package migration evidence. Start a new sandbox test with packages that declare their migrations.",
    });
  },
);

test("refuses an expired migration receipt while its credential is current", async ({
  live,
  orm,
}) => {
  let now = new Date("2026-01-01T12:00:00Z");
  const { control, claim, receipt } = await claimFreshPackageRun(live, image, { clock: () => now });
  const runs = sandboxRepository(orm);
  const before = (await runs.findRun(receipt.runId))!.migrationWitness;
  if (before?.state !== "CLAIMED") throw new Error("Missing claim deadline");
  expect(claim).toMatchObject({ migrationWitnessExpiresAt: before.expiresAt });
  now = new Date(before.expiresAt);
  expect(await control.readRunState(SYSTEM, claim.credential)).toEqual({ state: "RELEASING" });
  expect(await control.acknowledgeMigration(SYSTEM, claim.credential, receipt)).toBe(false);
  expect((await runs.findRun(receipt.runId))!.migrationWitness).toEqual(before);
});

const runState = async (orm: Parameters<typeof sandboxRepository>[0], runId: string) =>
  (await sandboxRepository(orm).findRun(runId))?.state;

test("a preparing run with packages is claimed for a package check", async ({ live, orm }) => {
  const { control, runId } = await startPackageRun(live, image);
  const claim = await control.claim(SYSTEM, "AGENT", image);
  expect(claim).toMatchObject({ id: runId, purpose: "CHECK_PACKAGES" });
  expect(claim!.migrationWitness).toBeUndefined();
  expect(await runState(orm, runId)).toBe("PREPARING");
});

test("a preparing run without packages is not claimed", async ({ live }) => {
  await live.start();
  expect(await live.control.claim(SYSTEM, "AGENT")).toBeNull();
});

test("a preparing run already claimed for a check is not claimed again", async ({ live }) => {
  const { control } = await startPackageRun(live, image);
  await control.claim(SYSTEM, "AGENT", image);
  expect(await control.claim(SYSTEM, "AGENT", image)).toBeNull();
});

test("a package check credential gets no run secrets", async ({ live }) => {
  const { control } = await startPackageRun(live, image);
  const claim = await control.claim(SYSTEM, "AGENT", image);
  expect(await control.readRunSecrets(SYSTEM, claim!.credential)).toBeNull();
});

test("a prepared run drops its check credential and gets its first witness", async ({ live }) => {
  const { control, service, runId } = await startPackageRun(live, image);
  const check = await control.claim(SYSTEM, "AGENT", image);
  await service.prepareRun(SYSTEM, runId);
  expect(await control.readRunSecrets(SYSTEM, check!.credential)).toBeNull();
  const serve = await control.claim(SYSTEM, "AGENT", image);
  expect(serve).toMatchObject({ id: runId, purpose: "SERVE" });
  expect(serve!.migrationWitness).toBeDefined();
});

test("a checked report keeps the run preparing", async ({ live, orm }) => {
  const { control, runId } = await startPackageRun(live, image);
  const claim = await control.claim(SYSTEM, "AGENT", image);
  const checked = { state: "PACKAGES_CHECKED" } as const;
  expect(await control.reportRunState(SYSTEM, claim!.credential, checked)).toBe(true);
  expect(await control.reportRunState(SYSTEM, "not-the-credential", checked)).toBe(false);
  expect(await runState(orm, runId)).toBe("PREPARING");
});

test("a failed check ends the run with the refused package", async ({ live }) => {
  const { control, service, runId } = await startPackageRun(live, image);
  const claim = await control.claim(SYSTEM, "AGENT", image);
  const refusedPackage = { moduleId: "acme.example", reason: "PACKAGE_FILE_MISSING" };
  expect(
    await control.reportRunState(SYSTEM, claim!.credential, {
      state: "FAILED",
      failure: "START_FAILED",
      refusedPackage,
    }),
  ).toBe(true);
  const { sandboxes } = await service.status(live.agent, { sandboxId: claim!.sandboxId });
  expect(sandboxes[0]?.run).toMatchObject({
    runId,
    state: "FAILED",
    migrations: { releaseStep: "START_FAILED", refusedPackage },
  });
});
