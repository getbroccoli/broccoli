import { eq, sql } from "drizzle-orm";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import {
  ADMIN,
  availableReleaseCapability,
  claimFreshPackageRun,
  employeeDirectory,
  emptyEmployeeDirectory,
  expect,
  migrationPackage,
  type SandboxLive,
  sandboxTest as test,
  signedIn,
  storedCandidate,
  SYSTEM,
  taskService,
  testLiveImage,
} from "#test/support";
// eslint-disable-next-line boundaries/dependencies -- Exercise the review use case that calls auto-publish after commit.
import { createSandboxReviewService } from "../../../modules/mcpAgents/app";
import { createAgentConnectionService } from "../../agentAccess";
import { moduleBuilds, sandboxes, sandboxRuns } from "../db";
import { createBuildApprovals } from "./buildApprovals";
import type { ReleaseCapability } from "./buildReleasePreflight";

const now = new Date("2026-12-10T12:00:00Z");
const { releaseIdentity } = testLiveImage;

test("publishes the ready mark through the owner's enabled connection", async ({ live, orm }) => {
  const { claim, input } = await markedPreview(live);
  const publishing = autoPublishing(live);
  await publishing.setAutoPublish(live.owner, { on: true });

  await publishing.publishMarked(live.agent, input);

  expect(
    (
      await orm.execute(sql`
    select tested_in_run, build_digest, requested_by_agent, release_requested_by, phase
    from module_builds
  `)
    ).rows,
  ).toEqual([
    {
      tested_in_run: claim.id,
      build_digest: input.buildDigest,
      requested_by_agent: true,
      release_requested_by: live.owner.user!.userId,
      phase: "RELEASE_REQUESTED",
    },
  ]);
});

test("turning auto-publish off during preflight leaves no publish attempt", async ({
  live,
  orm,
}) => {
  const { input } = await markedPreview(live);
  const publishing = autoPublishing(live, async () => {
    await publishing.setAutoPublish(live.owner, { on: false });
    return null;
  });
  await publishing.setAutoPublish(live.owner, { on: true });

  await publishing.publishMarked(live.agent, input);

  expect(await publishing.autoPublish(live.owner)).toBe(false);
  expect(await orm.select({ id: moduleBuilds.id }).from(moduleBuilds)).toEqual([]);
});

test("disconnecting the agent during preflight leaves no publish attempt", async ({
  live,
  orm,
}) => {
  const { input } = await markedPreview(live);
  const connections = createAgentConnectionService(live.dependencies);
  const publishing = autoPublishing(live, async () => {
    await connections.disconnectMyAgent(live.owner);
    return null;
  });
  await publishing.setAutoPublish(live.owner, { on: true });

  await publishing.publishMarked(live.agent, input);

  expect(await orm.select({ id: moduleBuilds.id }).from(moduleBuilds)).toEqual([]);
});

test("skips auto-publish when a replacement build is marked ready after the review", async ({
  live,
  orm,
}) => {
  const { input } = await markedPreview(live);
  const publishing = autoPublishing(live);
  await publishing.setAutoPublish(live.owner, { on: true });
  const candidate = await storedCandidate(live, migrationPackage("acme.notes"));
  const { input: replacement } = await markedPreview(live, candidate);
  expect(replacement.sandboxId).toBe(input.sandboxId);
  expect(replacement.runId).not.toBe(input.runId);
  expect(replacement.buildDigest).not.toBe(input.buildDigest);

  await publishing.publishMarked(live.agent, input);

  expect(await orm.select({ id: moduleBuilds.id }).from(moduleBuilds)).toEqual([]);
});

test("keeps the review request open when the run ends during auto-publish preflight", async ({
  live,
  orm,
  seed,
}) => {
  const { service, input } = await readyPreview(live);
  const employee = await seed.employee({ userId: live.owner.user!.userId });
  const owner = signedIn(orm, { employeeId: employee.id, profiles: ["OWNER"] });
  const publishing = autoPublishing(live, async () => {
    await live.end(input.runId);
    return null;
  });
  await publishing.setAutoPublish(live.owner, { on: true });
  const tasks = taskService(orm);
  const review = createSandboxReviewService({
    ...live.dependencies,
    sandboxes: service,
    tasks,
    directoryOf: employeeDirectory,
    publishing,
  });

  const { taskId, published } = await review.requestReview(live.agent, input);

  expect(published).toBeNull();
  expect(await tasks.readTask(owner, taskId)).toMatchObject({ status: "to_do" });
  expect(await orm.select({ id: moduleBuilds.id }).from(moduleBuilds)).toEqual([]);
});

test("marking the same digest again leaves one publish attempt", async ({ live, orm }) => {
  const { service, input } = await markedPreview(live);
  const publishing = autoPublishing(live);
  await publishing.setAutoPublish(live.owner, { on: true });
  await publishing.publishMarked(live.agent, input);
  await live.dependencies.transact((tx) => service.requestReview(live.agent, tx, input));

  await publishing.publishMarked(live.agent, input);

  expect((await orm.execute(sql`select id from module_builds`)).rows).toHaveLength(1);
});

test("a replacement connection starts with auto-publish off", async ({ live, orm, seed }) => {
  const { service, input } = await markedPreview(live);
  const publishing = autoPublishing(live);
  await publishing.setAutoPublish(live.owner, { on: true });
  const userId = live.owner.user!.userId;
  await orm.execute(sql`delete from oauth_consent where user_id = ${userId}`);
  const { connectionId } = await seed.agentConnection({ userId });
  const reconnected = PrincipalSecurityContext.user(live.owner.user!, emptyEmployeeDirectory, {
    agentConnection: { ...live.agent.agentConnection!, id: connectionId },
  });
  await live.dependencies.transact((tx) => service.requestReview(reconnected, tx, input));

  await publishing.publishMarked(reconnected, input);

  expect(await publishing.autoPublish(live.owner)).toBe(false);
  expect((await orm.execute(sql`select id from module_builds`)).rows).toEqual([]);
});

test("another person's agent cannot auto-publish its own marked preview", async ({
  live,
  orm,
  seed,
}) => {
  const { claim, input } = await markedPreview(live);
  const publishing = autoPublishing(live);
  await publishing.setAutoPublish(live.owner, { on: true });
  const person = await seed.user({ email: "avery.stone@example.com", name: "Avery Stone" });
  const { connectionId } = await seed.agentConnection({ userId: person.id });
  const agent = PrincipalSecurityContext.user(
    { ...ADMIN.user!, userId: person.id, email: person.email },
    emptyEmployeeDirectory,
    { agentConnection: { ...live.agent.agentConnection!, id: connectionId } },
  );
  await orm
    .update(sandboxes)
    .set({ createdBy: person.id })
    .where(eq(sandboxes.id, claim.sandboxId));
  await orm
    .update(sandboxRuns)
    .set({ startedBy: person.id, viaAgentConnection: connectionId })
    .where(eq(sandboxRuns.id, claim.id));

  await publishing.publishMarked(agent, input);

  expect((await orm.execute(sql`select id from module_builds`)).rows).toEqual([]);
});

test("re-marking an undone digest does not publish it again", async ({ live, orm }) => {
  const { service, input } = await markedPreview(live);
  const publishing = autoPublishing(live);
  await publishing.setAutoPublish(live.owner, { on: true });
  const { attempt } = await publishing.publishVersion(live.owner, input);
  const revert = {
    requestedBy: live.owner.user!.userId,
    requestedAt: now.toISOString(),
    evidence: "1",
    refusal: null,
    revertedAt: now.toISOString(),
  };
  await orm.execute(sql`update module_builds set phase = 'RELEASE_REVERTED',
     revert = ${JSON.stringify(revert)}::jsonb where id = ${attempt.id}`);
  await orm.update(sandboxes).set({ readyDigest: null }).where(eq(sandboxes.id, input.sandboxId));
  await live.dependencies.transact((tx) => service.requestReview(live.agent, tx, input));

  await publishing.publishMarked(live.agent, input);

  expect((await orm.execute(sql`select id, phase from module_builds`)).rows).toEqual([
    { id: attempt.id, phase: "RELEASE_REVERTED" },
  ]);
});

test.for(["an agent", "a non-owner"] as const)(
  "%s cannot turn on auto-publish",
  async (caller, { live }) => {
    const publishing = autoPublishing(live);

    await expect(
      publishing.setAutoPublish(caller === "an agent" ? live.agent : ADMIN, { on: true }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect(await publishing.autoPublish(live.owner)).toBe(false);
  },
);

function autoPublishing(live: SandboxLive, refusal?: ReleaseCapability["refusal"]) {
  const releaseCapability = availableReleaseCapability(live.dependencies.transact);
  return createBuildApprovals({
    ...live.dependencies,
    releaseIdentity,
    releaseCapability: { ...releaseCapability, refusal: refusal ?? releaseCapability.refusal },
    clock: () => now,
  });
}

async function markedPreview(live: SandboxLive, candidate?: { id: string; digest: string }) {
  const preview = await readyPreview(live, candidate);
  await live.dependencies.transact((tx) =>
    preview.service.requestReview(live.agent, tx, preview.input),
  );
  return preview;
}

async function readyPreview(live: SandboxLive, candidate?: { id: string; digest: string }) {
  const { claim, service, control, receipt } = await claimFreshPackageRun(live, releaseIdentity, {
    candidate,
  });
  await control.acknowledgeMigration(SYSTEM, claim.credential, receipt);
  await control.reportRunState(SYSTEM, claim.credential, { state: "READY", releaseIdentity });
  const input = { sandboxId: claim.sandboxId, runId: claim.id, buildDigest: receipt.buildDigest };
  return { claim, input, service };
}
