import { sql } from "drizzle-orm";
import type { Orm } from "@getbroccoli/sdk/db";

import {
  claimFreshPackageRun,
  demoSandbox,
  expect,
  sandboxRows,
  sandboxRunState,
  sandboxTest as test,
  type SandboxLive,
  SYSTEM,
  testLiveImage,
} from "#test/support";
import { sandboxRepository } from "../db";
import { sandboxDatabaseName } from "../domain";
import { createSandboxService } from "./sandboxService";
import { createSlotControlService, type SlotControlService } from "./slotControlService";

test("keeps the preview's rows when the agent puts a new build on it", async ({ live, orm }) => {
  const { releaseIdentity } = testLiveImage;
  const { claim, control, receipt, service } = await claimFreshPackageRun(live, releaseIdentity);
  await control.acknowledgeMigration(SYSTEM, claim.credential, receipt);
  await control.reportRunState(SYSTEM, claim.credential, { state: "READY", releaseIdentity });
  const before = await control.readRunSecrets(SYSTEM, claim.credential);
  await sandboxRows(before!.databaseUrl, createMarker);
  const kept = createSandboxService({
    ...live.dependencies,
    ...testLiveImage,
    prepareLauncher: { run: () => Promise.reject(new Error("Kept database ran preparation")) },
  });

  const { runId } = await service.update(live.agent, {
    sandboxId: claim.sandboxId,
    packageIds: [],
  });
  await kept.prepareRun(SYSTEM, runId);

  expect(await sandboxRepository(orm).findRun(runId)).toMatchObject({
    startingDatabase: "KEPT_DATABASE",
    baseBuildDigest: (await sandboxRepository(orm).findRun(claim.id))!.baseBuildDigest,
  });
  expect(await sandboxRunState(orm, runId)).toMatchObject({
    state: "RELEASING",
    preparedAt: expect.any(Date) as Date,
  });
  expect(
    await sandboxRows(await claimDatabase(control, runId), "select id from preview_marker"),
  ).toEqual([{ id: 42 }]);
});

test("keeps the preview's rows on restart", async ({ live, orm }) => {
  const { control, service, sandboxId, runId: previousRunId } = await previewWithRow(live);
  await live.end(previousRunId);

  const { runId } = await service.startStored(live.owner, { sandboxId });
  await service.prepareRun(SYSTEM, runId);

  expect(await sandboxRepository(orm).findRun(runId)).toMatchObject({
    startingDatabase: "KEPT_DATABASE",
  });
  expect(
    await sandboxRows(await claimDatabase(control, runId), "select id from preview_marker"),
  ).toEqual([{ id: 42 }]);
});

test("resets the preview on a fresh database", async ({ live, orm }) => {
  const { control, service, sandboxId } = await previewWithRow(live);

  const { runId } = await service.reset(live.agent, { sandboxId });
  await service.prepareRun(SYSTEM, runId);

  expect(await sandboxRepository(orm).findRun(runId)).toMatchObject({
    startingDatabase: "FRESH_DATABASE",
  });
  expect(await sandboxRows(await claimDatabase(control, runId), findMarker)).toEqual([
    { marker: null },
  ]);
});

test("starts on a fresh database when following live", async ({ live, orm }) => {
  const { control, service, sandboxId, runId: replaceRunId } = await previewWithRow(live);

  const { runId } = await service.startStored(SYSTEM, {
    sandboxId,
    replaceRunId,
    rebase: true,
  });
  await service.prepareRun(SYSTEM, runId);

  expect(await sandboxRepository(orm).findRun(runId)).toMatchObject({
    startingDatabase: "FRESH_DATABASE",
  });
  expect(await sandboxRows(await claimDatabase(control, runId), findMarker)).toEqual([
    { marker: null },
  ]);
});

test("starts on a fresh database when the starting data changes", async ({ live, orm }) => {
  const { control, service, sandboxId } = await previewWithRow(live);

  const next = await service.start(live.agent, {
    ...demoSandbox,
    startingData: "LIVE_SETTINGS_WITH_DEMO_PEOPLE",
  });
  await service.prepareRun(SYSTEM, next.runId);

  expect(next.sandboxId).toBe(sandboxId);
  expect(await sandboxRepository(orm).findRun(next.runId)).toMatchObject({
    startingDatabase: "FRESH_DATABASE",
  });
  expect(await sandboxRows(await claimDatabase(control, next.runId), findMarker)).toEqual([
    { marker: null },
  ]);
});

test("rejects the previous run's database login after keeping its data", async ({ live, orm }) => {
  const { control, service, sandboxId, databaseUrl } = await previewWithRow(live);
  const previousVerifier = await passwordVerifier(orm, sandboxId);
  const wrongPassword = new URL(databaseUrl);
  wrongPassword.password = "incorrect-password";
  const requiresPassword = await sandboxRows(wrongPassword.href, "select 1").then(
    () => false,
    (error: unknown) => {
      expect(error).toMatchObject({ code: "28P01" });
      return true;
    },
  );

  const { runId } = await service.start(live.agent, demoSandbox);
  await service.prepareRun(SYSTEM, runId);

  expect(await sandboxRepository(orm).findRun(runId)).toMatchObject({
    sandboxId,
    startingDatabase: "KEPT_DATABASE",
  });
  const nextUrl = await claimDatabase(control, runId);
  expect(new URL(nextUrl).password === new URL(databaseUrl).password).toBe(false);
  expect((await passwordVerifier(orm, sandboxId)) === previousVerifier).toBe(false);
  expect(await sandboxRows(nextUrl, "select 1 as connected")).toEqual([{ connected: 1 }]);
  // shortcut: Compose trusts logins, check the old login when Postgres enforces passwords.
  if (requiresPassword) {
    await expect(sandboxRows(databaseUrl, "select 1")).rejects.toMatchObject({ code: "28P01" });
  }
});

test("prepares a fresh database when the kept database is gone", async ({ live, orm }) => {
  const { control, service, sandboxId } = await previewWithRow(live);
  const { runId } = await service.start(live.agent, demoSandbox);
  const runs = sandboxRepository(orm);
  expect(await runs.findRun(runId)).toMatchObject({ startingDatabase: "KEPT_DATABASE" });
  await live.dependencies.databases.drop(sandboxId);

  await service.prepareRun(SYSTEM, runId);

  expect(await runs.findRun(runId)).toMatchObject({ startingDatabase: "FRESH_DATABASE" });
  expect(await sandboxRows(await claimDatabase(control, runId), findMarker)).toEqual([
    { marker: null },
  ]);
});

test("prepares a fresh database when the kept database is over its size limit", async ({
  live,
  orm,
}) => {
  const { control, service, sandboxId } = await previewWithRow(live);
  const { runId } = await service.update(live.agent, { sandboxId, packageIds: [] });
  const small = createSandboxService({ ...live.dependencies, ...testLiveImage, sizeLimit: 1 });

  await small.prepareRun(SYSTEM, runId);

  expect(await sandboxRepository(orm).findRun(runId)).toMatchObject({
    startingDatabase: "FRESH_DATABASE",
  });
  expect(await sandboxRows(await claimDatabase(control, runId), findMarker)).toEqual([
    { marker: null },
  ]);
});

test("starts fresh again when rebuilding a lost database fails", async ({ live, orm }) => {
  const { service, sandboxId } = await previewWithRow(live);
  const { runId } = await service.update(live.agent, { sandboxId, packageIds: [] });
  const runs = sandboxRepository(orm);
  expect(await runs.findRun(runId)).toMatchObject({ startingDatabase: "KEPT_DATABASE" });
  await live.dependencies.databases.drop(sandboxId);
  const failing = createSandboxService({
    ...live.dependencies,
    ...testLiveImage,
    prepareLauncher: { run: () => Promise.resolve({ code: 1, signal: null }) },
  });

  await failing.prepareRun(SYSTEM, runId);
  const retry = await service.start(live.agent, demoSandbox);

  expect(await sandboxRunState(orm, runId)).toMatchObject({ state: "FAILED", preparedAt: null });
  expect(await runs.findRun(retry.runId)).toMatchObject({ startingDatabase: "FRESH_DATABASE" });
});

test("starts fresh on the next follow-live check after a kept database rejects a changed migration", async ({
  live,
  orm,
}) => {
  const { control, service, sandboxId } = await previewWithRow(live);
  const { runId } = await service.start(live.agent, demoSandbox);
  await service.prepareRun(SYSTEM, runId);
  const runs = sandboxRepository(orm);
  expect(await runs.findRun(runId)).toMatchObject({ startingDatabase: "KEPT_DATABASE" });
  const claim = await control.claim(SYSTEM, "AGENT", testLiveImage.releaseIdentity);
  await control.reportRunState(SYSTEM, claim!.credential, {
    state: "FAILED",
    failure: "APPLIED_MIGRATION_DIFFERS",
  });
  expect(await runs.findRun(runId)).toMatchObject({ state: "FAILED" });

  await service.followLive(SYSTEM);

  const restarted = await runs.findLiveRun(sandboxId);
  expect(restarted).toMatchObject({
    state: "PREPARING",
    startingDatabase: "FRESH_DATABASE_AFTER_CHANGED_MIGRATION",
  });
  await service.prepareRun(SYSTEM, restarted!.id);
  expect(await sandboxRows(await claimDatabase(control, restarted!.id), findMarker)).toEqual([
    { marker: null },
  ]);
});

test("leaves a fresh run failed on the next follow-live check after it rejects a changed migration", async ({
  live,
  orm,
}) => {
  const { control, service, sandboxId, runId } = await preparedPreview(live);
  const claim = await control.claim(SYSTEM, "AGENT", testLiveImage.releaseIdentity);
  await control.reportRunState(SYSTEM, claim!.credential, {
    state: "FAILED",
    failure: "APPLIED_MIGRATION_DIFFERS",
  });

  await service.followLive(SYSTEM);

  const runs = sandboxRepository(orm);
  expect(await runs.findCurrentRuns([sandboxId])).toMatchObject([
    { id: runId, state: "FAILED", startingDatabase: "FRESH_DATABASE" },
  ]);
  expect(await runs.findLiveRun(sandboxId)).toBeNull();
});

test("allows applied package journals when the runner claims a kept database", async ({ live }) => {
  const { control, service } = await preparedPreview(live);
  const { runId } = await service.start(live.agent, demoSandbox);
  await service.prepareRun(SYSTEM, runId);

  const claim = await control.claim(SYSTEM, "AGENT", testLiveImage.releaseIdentity);

  expect(claim).toMatchObject({ id: runId, appliedPackageJournalsAllowed: true });
});

const createMarker = "create table preview_marker as select 42 as id";
const findMarker = "select to_regclass('preview_marker') as marker";

async function previewWithRow(live: SandboxLive) {
  const preview = await preparedPreview(live);
  const databaseUrl = await claimDatabase(preview.control, preview.runId);
  await sandboxRows(databaseUrl, createMarker);
  return { ...preview, databaseUrl };
}

async function preparedPreview(live: SandboxLive) {
  const dependencies = { ...live.dependencies, ...testLiveImage };
  const service = createSandboxService(dependencies);
  const control = createSlotControlService(dependencies);
  const { sandboxId, runId } = await service.start(live.agent, demoSandbox);
  await service.prepareRun(SYSTEM, runId);
  return { control, service, sandboxId, runId };
}

async function claimDatabase(control: SlotControlService, runId: string) {
  const claim = await control.claim(SYSTEM, "AGENT", testLiveImage.releaseIdentity);
  expect(claim?.id).toBe(runId);
  const secrets = await control.readRunSecrets(SYSTEM, claim!.credential);
  return secrets!.databaseUrl;
}

async function passwordVerifier(orm: Orm, sandboxId: string) {
  const { rows } = await orm.execute<{ rolpassword: string }>(
    sql`select rolpassword from pg_authid where rolname=${sandboxDatabaseName(sandboxId)}`,
  );
  return rows[0]!.rolpassword;
}
