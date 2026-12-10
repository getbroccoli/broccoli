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
