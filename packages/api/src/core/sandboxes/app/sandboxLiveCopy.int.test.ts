import { PERMISSION_PROFILES, PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import {
  claimFreshPackageRun,
  demoSandbox,
  emptyEmployeeDirectory,
  expect,
  type SandboxLive,
  sandboxTest,
  SYSTEM,
  type TestSeed,
} from "#test/support";
import { sandboxRuns } from "../db";
import { createSandboxService, type SandboxService } from "./sandboxService";

const fullSnapshot = { ...demoSandbox, startingData: "FULL_SNAPSHOT" } as const;
const availableCopy = () => Promise.resolve({ bytes: 0, imagesSkipped: 0 });

sandboxTest("starts a full snapshot for the owner's agent", async ({ live }) => {
  const service = createSandboxService({ ...live.dependencies, copyLive: availableCopy });

  const { sandboxId } = await service.start(live.agent, fullSnapshot);

  expect(await service.read(live.owner, sandboxId)).toMatchObject({
    startingData: "FULL_SNAPSHOT",
  });
});

sandboxTest("restarts a stopped full snapshot with its stored starting data", async ({ live }) => {
  const service = createSandboxService({ ...live.dependencies, copyLive: availableCopy });
  const { sandboxId } = await service.start(live.agent, fullSnapshot);
  await service.stop(live.agent, { sandboxId });

  const restarted = await service.startStored(live.agent, { sandboxId });

  expect(restarted).toMatchObject({ sandboxId, state: "PREPARING" });
  expect(await service.read(live.owner, sandboxId)).toMatchObject({
    startingData: "FULL_SNAPSHOT",
  });
});

sandboxTest("refuses a full snapshot for a non-owner's agent", async ({ live, seed }) => {
  const agent = await nonOwnerAgent(live, seed);
  const service = createSandboxService({ ...live.dependencies, copyLive: availableCopy });

  await expect(service.start(agent, fullSnapshot)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Only the owner's agent can start a sandbox on a copy of live.",
  });
});

sandboxTest("refuses a full snapshot when the copier is absent", async ({ live }) => {
  await expect(live.service.start(live.agent, fullSnapshot)).rejects.toMatchObject({
    code: "UNAVAILABLE",
    message: "Live copy isn't available on this installation.",
  });
});

sandboxTest(
  "a review of a preview on demo data restarts it on a copy of live with the same build",
  async ({ live, orm }) => {
    const preview = await readyPackagePreview(live, availableCopy);
    const [reviewed] = await orm.select().from(sandboxRuns);

    await requestReview(live, preview);

    expect(await preview.service.read(live.owner, preview.sandboxId)).toMatchObject({
      startingData: "FULL_SNAPSHOT",
      readyDigest: preview.buildDigest,
    });
    const runs = await orm.select().from(sandboxRuns);
    expect(runs).toHaveLength(2);
    expect(runs.find(({ id }) => id === preview.runId)).toMatchObject({
      state: "ENDED",
      endReason: "SLOT_TAKEN",
    });
    expect(runs.find(({ id }) => id !== preview.runId)).toMatchObject({
      state: "PREPARING",
      endedAt: null,
      build: reviewed!.build,
      buildDigest: preview.buildDigest,
    });
  },
);

sandboxTest(
  "a review keeps the preview on demo data where live can't be copied",
  async ({ live, orm }) => {
    const preview = await readyPackagePreview(live);

    await requestReview(live, preview);

    expect(await preview.service.read(live.owner, preview.sandboxId)).toMatchObject({
      startingData: "DEMO_DATA",
      readyDigest: preview.buildDigest,
    });
    expect(await orm.select().from(sandboxRuns)).toMatchObject([
      { id: preview.runId, state: "READY", endedAt: null },
    ]);
  },
);

sandboxTest("a review of a preview on a copy of live starts no new run", async ({ live, orm }) => {
  const service = createSandboxService({ ...live.dependencies, copyLive: availableCopy });
  const { sandboxId, runId } = await service.start(live.agent, fullSnapshot);
  await service.prepareRun(SYSTEM, runId);
  const run = await live.control.claim(SYSTEM, "AGENT");
  await live.control.reportRunState(SYSTEM, run!.credential, { state: "READY" });

  await requestReview(live, { service, sandboxId });

  expect(await orm.select().from(sandboxRuns)).toMatchObject([
    { id: runId, state: "READY", endedAt: null },
  ]);
});

sandboxTest(
  "a review keeps a preview created by a non-owner on demo data where live can be copied",
  async ({ live, seed, orm }) => {
    const agent = await nonOwnerAgent(live, seed);
    // The developer submits the candidate package as well as starting the preview.
    const developer = { ...live, owner: agent, agent };
    const preview = await readyPackagePreview(developer, availableCopy);

    await requestReview(developer, preview);

    expect(await preview.service.read(live.owner, preview.sandboxId)).toMatchObject({
      startingData: "DEMO_DATA",
    });
    expect(await orm.select().from(sandboxRuns)).toMatchObject([
      { id: preview.runId, state: "READY", endedAt: null },
    ]);
  },
);

/** A ready preview on demo data, with a stored candidate package. */
async function readyPackagePreview(live: SandboxLive, copyLive?: typeof availableCopy) {
  const image = "sha256:" + "1".repeat(64);
  // The helper's service takes live's dependencies as given, so the copier reaches it.
  const withCopy = { ...live, dependencies: { ...live.dependencies, copyLive } } as SandboxLive;
  const { service, control, claim, receipt } = await claimFreshPackageRun(withCopy, image);
  await control.acknowledgeMigration(SYSTEM, claim.credential, receipt);
  await control.reportRunState(SYSTEM, claim.credential, {
    state: "READY",
    releaseIdentity: image,
  });
  return { service, sandboxId: claim.sandboxId, runId: claim.id, buildDigest: receipt.buildDigest };
}

function requestReview(
  live: SandboxLive,
  { service, sandboxId }: { service: SandboxService; sandboxId: string },
) {
  return live.dependencies.transact((tx) => service.requestReview(live.agent, tx, { sandboxId }));
}

/** An agent of a developer who is not the instance owner, allowed to develop modules. */
async function nonOwnerAgent(live: SandboxLive, seed: TestSeed) {
  const user = await seed.user({ email: "developer@example.com" });
  const { connectionId } = await seed.agentConnection({ userId: user.id });
  return PrincipalSecurityContext.user(
    {
      userId: user.id,
      email: user.email,
      isOwner: false,
      employeeId: null,
      permissionProfiles: ["EMPLOYEE"],
    },
    emptyEmployeeDirectory,
    {
      agentConnection: { id: connectionId, scopes: live.agent.agentConnection!.scopes },
      profiles: {
        ...PERMISSION_PROFILES,
        EMPLOYEE: { ...PERMISSION_PROFILES.EMPLOYEE, operations: ["DEVELOP_MODULES"] },
      },
    },
  );
}
