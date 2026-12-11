import { sql, type Orm } from "@getbroccoli/sdk/db";
import { vi } from "vitest";
import {
  claimFreshPackageRun,
  expect,
  type SandboxLive,
  sandboxTest as test,
  SYSTEM,
  testLiveImage,
} from "#test/support";
import { createBuildApprovals } from "./buildApprovals";

const { releaseIdentity: image } = testLiveImage;
const available = { refusal: () => Promise.resolve(null), readBackup: () => Promise.resolve(null) };
const unavailable = "This installation cannot release builds.";

test.for([
  ["absent capability", image, undefined, unavailable],
  [
    "refusing capability",
    image,
    {
      refusal: () => Promise.resolve("Backup storage is full."),
      readBackup: () => Promise.resolve(null),
    },
    "Backup storage is full.",
  ],
  ["missing image", undefined, available, unavailable],
] as const)(
  "writes no attempt with %s",
  async ([, releaseIdentity, releaseCapability, message], { live, orm }) => {
    const { input } = await readyPreview(live);
    const publishing = createBuildApprovals({
      ...live.dependencies,
      releaseIdentity,
      releaseCapability: releaseCapability && {
        ...releaseCapability,
        transact: live.dependencies.transact,
      },
    });

    await expect(publishing.publishVersion(live.owner, input)).rejects.toMatchObject({
      code: "UNAVAILABLE",
      message,
    });
    expect(await attempts(orm)).toEqual([]);
  },
);

test("refuses a malformed live image before checking capability", async ({ live, orm }) => {
  const { input } = await readyPreview(live);
  const refusal = vi.fn(available.refusal);
  const publishing = createBuildApprovals({
    ...live.dependencies,
    releaseIdentity: "sha256:too-short",
    releaseCapability: {
      transact: live.dependencies.transact,
      refusal,
      readBackup: () => Promise.resolve(null),
    },
  });

  await expect(publishing.publishVersion(live.owner, input)).rejects.toMatchObject({
    code: "UNAVAILABLE",
    message: unavailable,
  });
  expect(refusal).not.toHaveBeenCalled();
  expect(await attempts(orm)).toEqual([]);
});

test("returns the committed attempt when the first request’s preflight rejects", async ({
  live,
  orm,
}) => {
  const input = await markedPreview(live);
  const { transact } = live.dependencies;
  const entered = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  const refusal = async () => {
    entered.resolve();
    await resume.promise;
    throw new Error("Preflight failed");
  };
  const deps = { ...live.dependencies, releaseIdentity: image };
  const first = createBuildApprovals({
    ...deps,
    releaseCapability: { transact, refusal, readBackup: () => Promise.resolve(null) },
  }).publishVersion(live.owner, input);
  const second = createBuildApprovals({ ...deps, releaseCapability: { ...available, transact } });
  try {
    await Promise.race([
      entered.promise,
      first.then(() => {
        throw new Error("First request skipped preflight");
      }),
    ]);
    const winner = await second.publishVersion(live.owner, input);
    expect(winner.created).toBe(true);
    expect(winner.attempt.phase).toBe("RELEASE_REQUESTED");
    resume.resolve();
    await expect(first).resolves.toEqual({ attempt: winner.attempt, created: false });
    expect(await attempts(orm)).toEqual([{ id: winner.attempt.id }]);
  } finally {
    resume.resolve();
    await Promise.allSettled([first]);
  }
});

test("propagates an unexpected preflight error and writes no attempt", async ({ live, orm }) => {
  const { input } = await readyPreview(live);
  const failure = new Error("Preflight failed");
  const publishing = createBuildApprovals({
    ...live.dependencies,
    releaseIdentity: image,
    releaseCapability: {
      transact: live.dependencies.transact,
      refusal: () => Promise.reject(failure),
      readBackup: () => Promise.resolve(null),
    },
  });

  await expect(publishing.publishVersion(live.owner, input)).rejects.toBe(failure);
  expect(await attempts(orm)).toEqual([]);
});

async function attempts(orm: Orm) {
  return (await orm.execute(sql`select id from module_builds`)).rows;
}

async function readyPreview(live: SandboxLive) {
  const { claim, service, control, receipt } = await claimFreshPackageRun(live, image);
  await control.acknowledgeMigration(SYSTEM, claim.credential, receipt);
  await control.reportRunState(SYSTEM, claim.credential, {
    state: "READY",
    releaseIdentity: image,
  });
  const input = { sandboxId: claim.sandboxId, runId: claim.id, buildDigest: receipt.buildDigest };
  return { input, service };
}

async function markedPreview(live: SandboxLive) {
  const { input, service } = await readyPreview(live);
  await live.dependencies.transact((tx) => service.requestReview(live.agent, tx, input));
  return input;
}
