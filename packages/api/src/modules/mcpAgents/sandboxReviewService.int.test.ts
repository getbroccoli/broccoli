import { readFileSync } from "node:fs";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  availableReleaseCapability,
  claimFreshPackageRun,
  confirmedBuild,
  createBeforeCommitBus,
  createEventBus,
  employeeDirectory,
  expect,
  noAppPages,
  type SandboxLive,
  sandboxTest,
  seedBuildApproval,
  signedIn,
  storedCandidate,
  SYSTEM,
  taskService,
  testLiveImage,
  transactor,
} from "#test/support";
// eslint-disable-next-line broccoliImports/import-rules -- Package the Example fixture for a second preview version.
import { buildExampleVersion } from "../../../../module-example/test/support/buildExampleVersion";
import { createAgentTokenService } from "../../core/agentAccess";
import { createModuleOptionsService } from "../../core/moduleOptions";
import { createBuildApprovals } from "../../core/sandboxes";
import { mcpAgentsModule } from "./index";
import { createSandboxReviewService } from "./app";

const { releaseIdentity } = testLiveImage;
const availableCopy = () => Promise.resolve({ bytes: 0, imagesSkipped: 0 });
const test = sandboxTest.extend<{
  owner: SecurityContext;
  review: Awaited<ReturnType<typeof reviewOf>> & { owner: SecurityContext };
}>({
  owner: async ({ live, orm, seed }, use) => {
    const employee = await seed.employee({
      userId: live.owner.user!.userId,
      firstName: "Avery",
      lastName: "Stone",
    });
    await use(signedIn(orm, { employeeId: employee.id, profiles: ["OWNER"] }));
  },
  review: async ({ live, owner }, use) => {
    await use({ ...(await reviewOf(live)), owner });
  },
});

test("a review that restarts the preview on a copy of live says so and links its task to the new run", async ({
  live,
  owner,
}) => {
  const review = await reviewOf(live, availableCopy);

  const answer = await review.service.requestReview(live.agent, review.input);

  expect(answer.restartingOnLiveCopy).toBe(true);
  const { run } = await live.service.read(live.owner, review.input.sandboxId);
  expect(run!.id).not.toBe(review.input.runId);
  const { edges } = await review.tasks.readTaskHistory(owner, answer.taskId, {});
  expect(edges[0]!.node.cause).toEqual({ kind: "SANDBOX_REVIEW_REQUESTED", ref: run!.id });
});

test("answers that a review keeps the preview on demo data where live can't be copied", async ({
  live,
  review,
}) => {
  const answer = await review.service.requestReview(live.agent, review.input);

  expect(answer.restartingOnLiveCopy).toBe(false);
});

test("replaces the open review task with a task named after the preview", async ({
  live,
  review,
}) => {
  const { taskId } = await review.service.requestReview(live.agent, review.input);
  const next = await readyInput(live, await nextCandidate(live));

  const created = await review.service.requestReview(live.agent, next.input);

  const { needsYou } = await review.tasks.listMyTasks(review.owner);
  expect(needsYou).toMatchObject([{ id: created.taskId, title: "Try Demo company in Studio" }]);
  expect(await review.tasks.readTask(review.owner, taskId)).toMatchObject({ status: "cancelled" });
});

test("describes the changed module and sums up the agent's note in the review task", async ({
  live,
  review,
}) => {
  const note = "Adds an approval step for expenses.\n\n## Key pages\n- **Expenses**: the claims";

  const { taskId } = await review.service.requestReview(live.agent, { ...review.input, note });

  expect(await review.tasks.readTask(review.owner, taskId)).toMatchObject({
    description:
      "Version 0.1.0 of Example is ready to try.\nNote from the agent: Adds an approval step for expenses.",
  });
});

test("uses a general review task description when live already runs the preview's build", async ({
  live,
  orm,
  review,
}) => {
  const { sandboxes } = await live.service.status(live.owner, {
    sandboxId: review.input.sandboxId,
  });
  const packages = sandboxes[0]!.build.packages.map(({ digest }) => digest);
  await seedBuildApproval(orm, packages, confirmedBuild());

  const { taskId } = await review.service.requestReview(live.agent, review.input);

  expect(await review.tasks.readTask(review.owner, taskId)).toMatchObject({
    description: "Your agent's changes are ready to try.",
  });
});

test("shows the agent's review note on the owner's marked preview", async ({ live, review }) => {
  const note = "Adds an approval step for expenses.";

  await review.service.requestReview(live.agent, { sandboxId: review.input.sandboxId, note });

  expect(await live.service.read(live.owner, review.input.sandboxId)).toMatchObject({
    readyDigest: review.input.buildDigest,
    readyNote: note,
    readyAt: expect.any(Date) as Date,
  });
});

test("clears the note and time when a new build replaces the marked build", async ({
  live,
  review,
}) => {
  await review.service.requestReview(live.agent, {
    sandboxId: review.input.sandboxId,
    note: "Adds an approval step for expenses.",
  });
  const candidate = await nextCandidate(live);

  await readyInput(live, candidate);

  expect(await live.service.read(live.owner, review.input.sandboxId)).toMatchObject({
    readyDigest: null,
    readyNote: null,
    readyAt: null,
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

async function nextCandidate(live: SandboxLive) {
  using archive = buildExampleVersion({ version: "0.1.1" });
  return storedCandidate(live, {
    moduleId: "acme.example",
    version: "0.1.1",
    digest: archive.digest,
    bytes: readFileSync(archive.path),
  });
}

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

async function reviewOf(live: SandboxLive, copyLive?: typeof availableCopy) {
  // The helper's service takes live's dependencies as given, so the copier reaches it.
  const withCopy = { ...live, dependencies: { ...live.dependencies, copyLive } } as SandboxLive;
  const { service: sandboxes, input } = await readyInput(withCopy);
  const { orm, logger } = live.dependencies;
  const beforeCommit = createBeforeCommitBus();
  const transact = transactor(orm, createEventBus(logger), beforeCommit);
  const tasks = taskService(orm, { transact });
  const core = { ...live.dependencies, transact, dataDir: "." };
  const releaseCapability = availableReleaseCapability(transact);
  const { eventsBeforeCommit: handler } = mcpAgentsModule({
    ...core,
    toolParts: [],
    fileOperations: () => [],
    appPages: () => noAppPages,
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
