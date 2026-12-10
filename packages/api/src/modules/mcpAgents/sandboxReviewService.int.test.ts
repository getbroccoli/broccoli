import { readFileSync } from "node:fs";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  availableReleaseCapability,
  claimFreshPackageRun,
  createBeforeCommitBus,
  createEventBus,
  employeeDirectory,
  expect,
  type SandboxLive,
  sandboxTest,
  signedIn,
  storedCandidate,
  SYSTEM,
  taskService,
  testLiveImage,
  transactor,
} from "#test/support";
// eslint-disable-next-line boundaries/no-unknown-dependencies -- Package the Example fixture for a second preview version.
import { buildExampleVersion } from "../../../../module-example/test/support/buildExampleVersion";
import { createAgentTokenService } from "../../core/agentAccess";
import { createModuleOptionsService } from "../../core/moduleOptions";
import { createBuildApprovals } from "../../core/sandboxes";
import { mcpAgentsModule } from "./index";
import { createSandboxReviewService } from "./app";

const { releaseIdentity } = testLiveImage;
const test = sandboxTest.extend<{
  review: Awaited<ReturnType<typeof reviewOf>> & { owner: SecurityContext };
}>({
  review: async ({ live, orm, seed }, use) => {
    const employee = await seed.employee({
      userId: live.owner.user!.userId,
      firstName: "Avery",
      lastName: "Stone",
    });
    const owner = signedIn(orm, { employeeId: employee.id, profiles: ["OWNER"] });
    await use({ ...(await reviewOf(live)), owner });
  },
});

test("replaces the open review task with a task titled for the newly marked version", async ({
  live,
  review,
}) => {
  const { taskId } = await review.service.requestReview(live.agent, review.input);
  using archive = buildExampleVersion({ version: "0.1.1" });
  const candidate = await storedCandidate(live, {
    moduleId: "acme.example",
    version: "0.1.1",
    digest: archive.digest,
    bytes: readFileSync(archive.path),
  });
  const next = await readyInput(live, candidate);

  const created = await review.service.requestReview(live.agent, next.input);

  const { needsYou } = await review.tasks.listMyTasks(review.owner);
  expect(needsYou).toMatchObject([{ id: created.taskId, title: "Try version 0.1.1 in Studio" }]);
  expect(await review.tasks.readTask(review.owner, taskId)).toMatchObject({
    status: "cancelled",
    cancelReason: "A newer version is ready to try.",
  });
});

test("publishing cancels the open review task in the publish transaction", async ({
  live,
  review,
}) => {
  const { taskId } = await review.service.requestReview(live.agent, review.input);
  const seen: string[] = [];
  review.beforeCommit.subscribe(async (tx) => {
    const [task] = await review.tasks.readTasksInTransaction(tx, [taskId]);
    seen.push(task!.status);
  });

  await review.publish();

  // The cancel publishes its own status change, which the handlers see in a second round.
  expect(new Set(seen)).toEqual(new Set(["cancelled"]));
  expect(await review.tasks.readTask(review.owner, taskId)).toMatchObject({
    status: "cancelled",
    cancelReason: "Version 0.1.0 was published.",
  });
});

test("rolling back a publish leaves the review task open", async ({ live, review }) => {
  const { taskId } = await review.service.requestReview(live.agent, review.input);
  const rollback = new Error("Roll back after the publish handler");
  review.beforeCommit.subscribe(() => Promise.reject(rollback));

  await expect(review.publish()).rejects.toBe(rollback);

  expect(await review.tasks.readTask(review.owner, taskId)).toMatchObject({ status: "to_do" });
});

async function readyInput(live: SandboxLive, candidate?: { id: string; digest: string }) {
  const { claim, control, receipt, service } = await claimFreshPackageRun(live, releaseIdentity, {
    candidate,
  });
  await control.acknowledgeMigration(SYSTEM, claim.credential, receipt);
  await control.reportRunState(SYSTEM, claim.credential, { state: "READY", releaseIdentity });
  return {
    service,
    input: { sandboxId: claim.sandboxId, runId: claim.id, buildDigest: receipt.buildDigest },
  };
}

async function reviewOf(live: SandboxLive) {
  const { service: sandboxes, input } = await readyInput(live);
  const { orm, logger } = live.dependencies;
  const beforeCommit = createBeforeCommitBus();
  const transact = transactor(orm, createEventBus(logger), beforeCommit);
  const tasks = taskService(orm, { transact });
  const core = { ...live.dependencies, transact, dataDir: "." };
  const releaseCapability = availableReleaseCapability(transact);
  const { eventsBeforeCommit: handler } = mcpAgentsModule({
    ...core,
    toolParts: [],
    tasks,
    agentTokens: createAgentTokenService({ ...core, areas: [] }),
    moduleOptions: createModuleOptionsService({ ...core, declarations: () => new Map() }),
    sandboxSettings: { deployment: { mode: "self_hosted" }, sandboxes },
    demoOwnerName: "Avery Stone",
  });
  if (handler) beforeCommit.subscribe(handler);
  return {
    input,
    beforeCommit,
    tasks,
    service: createSandboxReviewService({
      ...core,
      sandboxes,
      tasks,
      directoryOf: employeeDirectory,
    }),
    publish: () =>
      createBuildApprovals({
        ...core,
        releaseIdentity,
        releaseCapability,
      }).publishVersion(live.owner, input),
  };
}
