import { sql } from "drizzle-orm";
import type { Transact } from "@getbroccoli/sdk/db";

import {
  ADMIN,
  availableReleaseCapability,
  demoSandbox,
  expect,
  lockWait,
  nextSandboxRun,
  publishingAgent,
  readyRun,
  type SandboxLive,
  sandboxTest as test,
  SYSTEM,
  testLiveImage,
} from "#test/support";
import { moduleBuildsRepository } from "../db";
import { buildDigest } from "../domain";
import { createBuildApprovals } from "./buildApprovals";
import { createSandboxService } from "./sandboxService";
import { createSlotControlService } from "./slotControlService";

const now = new Date("2026-12-07T12:00:00Z");
const { releaseIdentity } = testLiveImage;

test("publishes the ready run in one pending attempt", async ({ live, orm }) => {
  const input = await markedPreview(live);

  const { attempt, created } = await publishing(live).publishVersion(live.owner, input);

  expect(created).toBe(true);
  expect(await moduleBuildsRepository(orm).pendingPublishAttempt()).toEqual(attempt);
  expect((await orm.execute(sql`select id from module_builds`)).rows).toEqual([{ id: attempt.id }]);
  expect(attempt).toMatchObject({
    testedInRun: input.runId,
    buildDigest: input.buildDigest,
    phase: "RELEASE_REQUESTED",
    approvedBy: live.owner.user!.userId,
    approvedAt: now,
    releaseRequestedBy: live.owner.user!.userId,
    releaseRequestedAt: now,
    module: "acme.example",
    version: "0.1.0",
  });
});

test("returns the pending attempt to a repeat with uppercase ids", async ({ live }) => {
  const input = await markedPreview(live);
  const upper = {
    ...input,
    sandboxId: input.sandboxId.toUpperCase(),
    runId: input.runId.toUpperCase(),
  };

  const first = await publishing(live).publishVersion(live.owner, upper);
  const repeated = await publishing(live).publishVersion(live.owner, upper);

  expect(repeated).toEqual({ attempt: first.attempt, created: false });
});

test("publishes the ready run in one pending attempt for the owner's agent with publish scope", async ({
  live,
  orm,
}) => {
  const input = await markedPreview(live);
  const agent = publishingAgent(orm, live.owner, live.agent.agentConnection!.id);

  const { attempt, created } = await publishing(live).publishVersion(agent, input);

  expect(created).toBe(true);
  expect(await moduleBuildsRepository(orm).pendingPublishAttempt()).toMatchObject({
    id: attempt.id,
    testedInRun: input.runId,
    buildDigest: input.buildDigest,
    releaseRequestedBy: live.owner.user!.userId,
  });
  expect((await orm.execute(sql`select id from module_builds`)).rows).toEqual([{ id: attempt.id }]);
});

test("refuses a non-owner's agent with publish scope", async ({ live, orm, seed }) => {
  const input = await markedPreview(live);
  const { connectionId } = await seed.agentConnection({ userId: ADMIN.user!.userId });
  const agent = publishingAgent(orm, ADMIN, connectionId);

  await expect(publishing(live).publishVersion(agent, input)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  expect(await moduleBuildsRepository(orm).pendingPublishAttempt()).toBeNull();
});

test("refuses release readback to the owner's agent with publish scope", async ({ live, orm }) => {
  const agent = publishingAgent(orm, live.owner, live.agent.agentConnection!.id);

  await expect(publishing(live).releaseReadback(agent)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});

test("refuses to publish a preview before the agent marks it ready", async ({ live, orm }) => {
  const { input } = await readyRun(live);

  await expect(publishing(live).publishVersion(live.owner, input)).rejects.toMatchObject({
    code: "PREVIEW_CHANGED",
  });

  expect(await moduleBuildsRepository(orm).pendingPublishAttempt()).toBeNull();
});

test.for(["digest", "run"] as const)(
  "refuses a stale %s without writing an attempt",
  async (changed, { live, orm }) => {
    const { input } = await readyRun(live);
    if (changed === "digest") input.buildDigest = "sha256:" + "f".repeat(64);
    else {
      await live.end(input.runId);
      await nextSandboxRun(orm, input.runId);
    }

    await expect(publishing(live).publishVersion(live.owner, input)).rejects.toMatchObject({
      code: "PREVIEW_CHANGED",
    });

    expect((await orm.execute(sql`select id from module_builds`)).rows).toEqual([]);
  },
);

test("returns the same pending attempt to a concurrent publish of the same run and digest", async ({
  live,
  orm,
}) => {
  const note = "Adds expense approvals";
  const input = await markedPreview(live, note);
  const wait = lockWait(orm);
  const holding = publishing(live, wait.beforeCommit(live.dependencies.transact));
  const first = holding.publishVersion(live.owner, input);

  const [, second] = await wait.during(first, () =>
    publishing(live).publishVersion(live.owner, input),
  );

  const { attempt } = await first;
  expect(attempt.note).toBe(note);
  expect(second).toEqual({ status: "fulfilled", value: { attempt, created: false } });
  expect(await moduleBuildsRepository(orm).pendingPublishAttempt()).toEqual(attempt);
  expect((await orm.execute(sql`select id from module_builds`)).rows).toEqual([{ id: attempt.id }]);
});

test.for(["an agent", "a non-owner"] as const)(
  "refuses a publish from %s",
  async (caller, { live, orm }) => {
    const { input } = await readyRun(live);

    await expect(
      publishing(live).publishVersion(caller === "an agent" ? live.agent : ADMIN, input),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect((await orm.execute(sql`select id from module_builds`)).rows).toEqual([]);
  },
);

test("refuses a preview that already runs on live", async ({ live, orm }) => {
  const dependencies = { ...live.dependencies, releaseIdentity };
  const sandbox = createSandboxService(dependencies);
  const control = createSlotControlService(dependencies);
  const { sandboxId, runId } = await sandbox.start(live.agent, demoSandbox);
  await sandbox.prepareRun(SYSTEM, runId);
  const claim = await control.claim(SYSTEM, "AGENT", releaseIdentity);
  await control.reportRunState(SYSTEM, claim!.credential, { state: "READY", releaseIdentity });

  const buildDigestOfPreview = buildDigest({ ...testLiveImage, packages: [] });
  await expect(
    publishing(live).publishVersion(live.owner, {
      sandboxId,
      runId,
      buildDigest: buildDigestOfPreview,
    }),
  ).rejects.toMatchObject({ code: "CONFLICT", message: "This build already runs on live." });

  expect((await orm.execute(sql`select id from module_builds`)).rows).toEqual([]);
});

test("records a retry after startup refusal as a second attempt", async ({ live, orm }) => {
  const input = await markedPreview(live);
  const service = publishing(live);
  const first = await service.publishVersion(live.owner, input);
  await orm.execute(sql`update module_builds set phase = 'RELEASE_REFUSED',
    failure = 'BACKUP_SPACE' where id = ${first.attempt.id}`);

  const second = await service.publishVersion(live.owner, input);

  expect(second.created).toBe(true);
  expect((await orm.execute(sql`select id, phase from module_builds order by phase`)).rows).toEqual(
    [
      { id: first.attempt.id, phase: "RELEASE_REFUSED" },
      { id: second.attempt.id, phase: "RELEASE_REQUESTED" },
    ],
  );
});

function publishing(live: SandboxLive, transact: Transact = live.dependencies.transact) {
  return createBuildApprovals({
    ...live.dependencies,
    releaseIdentity,
    releaseCapability: availableReleaseCapability(transact),
    clock: () => now,
  });
}

async function markedPreview(live: SandboxLive, note?: string) {
  const { input, service } = await readyRun(live);
  await live.dependencies.transact((tx) =>
    service.requestReview(live.agent, tx, { ...input, note }),
  );
  return input;
}
