import { randomUUID } from "node:crypto";
import {
  claimFreshPackageRun,
  expect,
  sandboxTest as test,
  SYSTEM,
  testLiveImage,
  type SandboxLive,
} from "#test/support";

import { session } from "../../auth";
import { createSandboxReviewService } from "./sandboxReviewService";

test("keeps candidate landing on the candidate's new menu path", async ({ live, orm }) => {
  const { releaseIdentity } = testLiveImage;
  const { claim, control, receipt } = await claimFreshPackageRun(live, releaseIdentity);
  await control.acknowledgeMigration(SYSTEM, claim.credential, receipt);
  await control.reportRunState(SYSTEM, claim.credential, { state: "READY", releaseIdentity });
  const sessionId = randomUUID();
  await orm.insert(session).values({
    id: sessionId,
    token: randomUUID(),
    userId: live.owner.user!.userId,
    expiresAt: new Date(Date.now() + 60_000),
    updatedAt: new Date(),
  });
  const liveOrigin = "https://live.test";
  const service = createSandboxReviewService({
    ...live.dependencies,
    releaseIdentity,
    clock: () => new Date(),
    slotSites: { AGENT: { runUrl: "https://*.pages.dev" } },
    readouts: {
      transportFor: (slot) =>
        slot === claim.slot
          ? {
              get: (path) =>
                Promise.resolve(
                  path === `/v1/runs/${claim.id}/app-menu`
                    ? { status: 200, body: { paths: ["/existing", "/claims"] } }
                    : { status: 404, body: {} },
                ),
            }
          : null,
    },
  });

  const { url } = await service.open(live.owner, {
    sandboxId: claim.sandboxId,
    sessionId,
    publicOrigin: () => Promise.resolve(liveOrigin),
    trustedLiveOrigin: () => Promise.resolve(liveOrigin),
    liveMenuPaths: ["/existing"],
  });
  expect(url).not.toBeNull();
  const handoff = new URL(url!);
  const exchanged = await service.exchange(SYSTEM, {
    slot: claim.slot,
    credential: claim.credential,
    origin: handoff.origin,
    choice: { kind: "HANDOFF", handoff: handoff.hash.slice(1) },
    deadlineAt: Date.now() + 5_000,
  });

  expect(exchanged?.returnPath).toBe("/claims");
});

test("opens no review handoff while the preview is not serving", async ({ live }) => {
  const { service, input } = await reviewReadyToOpen(live, () => Promise.resolve(false));

  const opened = await service.open(live.owner, input);

  expect(opened).toEqual({ url: null });
});

test("returns a review handoff link when the preview is serving", async ({ live }) => {
  const { service, input } = await reviewReadyToOpen(live, () => Promise.resolve(true));

  const opened = await service.open(live.owner, input);

  expect(opened.url).toMatch(/\/sign-in\?review=1#.+$/);
});

async function reviewReadyToOpen(
  live: SandboxLive,
  runServing: (origin: string) => Promise<boolean>,
) {
  const { releaseIdentity } = testLiveImage;
  const { claim, control, receipt } = await claimFreshPackageRun(live, releaseIdentity);
  await control.acknowledgeMigration(SYSTEM, claim.credential, receipt);
  await control.reportRunState(SYSTEM, claim.credential, { state: "READY", releaseIdentity });
  const sessionId = randomUUID();
  await live.dependencies.orm.insert(session).values({
    id: sessionId,
    token: randomUUID(),
    userId: live.owner.user!.userId,
    expiresAt: new Date(Date.now() + 60_000),
    updatedAt: new Date(),
  });
  const service = createSandboxReviewService({
    ...live.dependencies,
    releaseIdentity,
    clock: () => new Date(),
    slotSites: { AGENT: { runUrl: "https://*.pages.dev" } },
    runServing,
  });
  const liveOrigin = "https://live.test";
  return {
    service,
    input: {
      sandboxId: claim.sandboxId,
      sessionId,
      publicOrigin: () => Promise.resolve(liveOrigin),
      trustedLiveOrigin: () => Promise.resolve(liveOrigin),
      liveMenuPaths: ["/existing"],
    },
  };
}
