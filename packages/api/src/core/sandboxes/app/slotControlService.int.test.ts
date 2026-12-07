import { eq } from "drizzle-orm";
import { claimFreshPackageRun, expect, sandboxTest as test, SYSTEM } from "#test/support";
import { createSlotControlService } from "../app";
import { sandboxRepository, sandboxRuns } from "../db";
import { PUBLIC_SUFFIX_SITES } from "../domain";

const image = "sha256:1111111111111111111111111111111111111111111111111111111111111111";
const otherImage = "sha256:2222222222222222222222222222222222222222222222222222222222222222";

test("claims a run on its own configured host", async ({ live }) => {
  const { runId } = await live.start();
  await live.prepare(runId);
  const control = createSlotControlService({
    ...live.dependencies,
    runHosts: {
      runUrl: "https://*.pages.dev:8443",
      liveUrl: "https://live.test",
      sites: PUBLIC_SUFFIX_SITES,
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
    },
  });
  expect(await control.claim(SYSTEM, "AGENT")).toBeNull();
  expect(await orm.select().from(sandboxRuns).where(eq(sandboxRuns.id, runId))).toMatchObject([
    { state: "FAILED", endReason: "FAILED" },
  ]);
});

test("refuses a receipt for different run facts and for a replaced first claim", async ({
  live,
  orm,
}) => {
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
  const next = await control.claim(SYSTEM, "AGENT", image);
  expect(next?.id).toBe(receipt.runId);
  expect(next!.migrationWitness).toBeUndefined();
  expect(await control.acknowledgeMigration(SYSTEM, claim.credential, receipt)).toBe(false);
  expect(await control.acknowledgeMigration(SYSTEM, next!.credential, receipt)).toBe(false);
  expect((await runs.findRun(receipt.runId))!.migrationWitness).toEqual(before);
});

test("refuses an expired migration receipt while its credential is current", async ({
  live,
  orm,
}) => {
  let now = new Date("2026-01-01T12:00:00Z");
  const { control, claim, receipt } = await claimFreshPackageRun(live, image, { clock: () => now });
  const runs = sandboxRepository(orm);
  const before = (await runs.findRun(receipt.runId))!.migrationWitness;
  if (before?.state !== "CLAIMED") throw new Error("Missing claim deadline");
  now = new Date(before.expiresAt + 1);
  expect(await control.readRunState(SYSTEM, claim.credential)).toEqual({ state: "RELEASING" });
  expect(await control.acknowledgeMigration(SYSTEM, claim.credential, receipt)).toBe(false);
  expect((await runs.findRun(receipt.runId))!.migrationWitness).toEqual(before);
});
