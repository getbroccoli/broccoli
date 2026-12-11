import {
  confirmedBuild,
  expect,
  migrationPackage,
  sandboxTest as test,
  seedBuildApproval,
  storedCandidate,
  testLiveImage,
} from "#test/support";
import { createBuildApprovals } from "./buildApprovals";

test("reads a stopped preview after live gains a module", async ({ live, orm }) => {
  const { sandboxId, runId } = await live.start();
  await live.end(runId);
  const { digest } = await storedCandidate(live, migrationPackage("acme.notes"));
  await seedBuildApproval(orm, [digest], confirmedBuild());
  const approvals = createBuildApprovals({ ...live.dependencies, ...testLiveImage });

  const facts = await approvals.previewFacts(live.owner, sandboxId);

  expect(facts).toMatchObject({ runId: null, version: null, state: "PREVIEW_STOPPED" });
});

test("says the agent started the preview it started", async ({ live }) => {
  const { sandboxId } = await live.start();
  const approvals = createBuildApprovals({ ...live.dependencies, ...testLiveImage });

  const facts = await approvals.previewFacts(live.owner, sandboxId);

  expect(facts).toMatchObject({ startedByAgent: true });
});

test("says the agent did not start a preview the owner restarted", async ({ live }) => {
  const { sandboxId } = await live.start();
  await live.service.stop(live.owner, { sandboxId });
  await live.service.startStored(live.owner, { sandboxId });
  const approvals = createBuildApprovals({ ...live.dependencies, ...testLiveImage });

  const facts = await approvals.previewFacts(live.owner, sandboxId);

  expect(facts).toMatchObject({ startedByAgent: false });
});
