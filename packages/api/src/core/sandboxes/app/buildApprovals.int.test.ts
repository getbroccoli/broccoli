import {
  claimFreshPackageRun,
  confirmedBuild,
  expect,
  migrationPackage,
  sandboxTest as test,
  seedBuildApproval,
  storedCandidate,
  SYSTEM,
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

test("names the preview's module by its own menu entry", async ({ live }) => {
  const { claim, control, receipt } = await claimFreshPackageRun(
    live,
    testLiveImage.releaseIdentity,
  );
  await control.acknowledgeMigration(SYSTEM, claim.credential, receipt);
  await control.reportRunState(SYSTEM, claim.credential, {
    state: "READY",
    releaseIdentity: testLiveImage.releaseIdentity,
  });
  const approvals = createBuildApprovals({
    ...live.dependencies,
    ...testLiveImage,
    liveMenuPaths: [],
    readouts: {
      readAppMenu: () =>
        Promise.resolve({
          paths: ["/example"],
          entries: [{ moduleId: "acme.example", label: "Example", path: "/example" }],
        }),
    },
  });

  const facts = await approvals.previewFacts(live.owner, claim.sandboxId);

  expect(facts).toMatchObject({ module: "acme.example", menuLabel: "Example" });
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
