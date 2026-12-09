import { vi } from "vitest";
import {
  buildApproval,
  buildApprovalDependencies,
  expect,
  OWNER,
  test,
  testedBuild,
} from "#test/support";
import { moduleBuildsRepository } from "../db";
import { createBuildApprovals } from "./buildApprovals";

const image = testedBuild.releaseIdentity;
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
  "preserves the approval with %s",
  async ([, releaseIdentity, releaseCapability, message], { orm, transact }) => {
    const repository = moduleBuildsRepository(orm);
    const approval = await repository.approve(buildApproval());
    const approvals = createBuildApprovals({
      ...buildApprovalDependencies(orm, transact),
      releaseIdentity,
      releaseCapability: releaseCapability && { ...releaseCapability, transact },
    });

    await expect(
      approvals.releaseBuild(OWNER, { approvedBuildId: approval.id }),
    ).rejects.toMatchObject({
      code: "UNAVAILABLE",
      message,
    });
    expect(await repository.findApproval(approval.id)).toEqual(approval);
  },
);

test("refuses a matching build with a malformed live image before checking capability", async ({
  orm,
  transact,
}) => {
  const repository = moduleBuildsRepository(orm);
  const releaseIdentity = "sha256:too-short";
  const approval = await repository.approve(buildApproval({ ...testedBuild, releaseIdentity }));
  const refusal = vi.fn(available.refusal);
  const approvals = createBuildApprovals({
    ...buildApprovalDependencies(orm, transact),
    releaseIdentity,
    releaseCapability: { transact, refusal, readBackup: () => Promise.resolve(null) },
  });

  await expect(
    approvals.releaseBuild(OWNER, { approvedBuildId: approval.id }),
  ).rejects.toMatchObject({
    code: "UNAVAILABLE",
    message: unavailable,
  });
  expect(refusal).not.toHaveBeenCalled();
  expect(await repository.findApproval(approval.id)).toEqual(approval);
});

test("returns the committed attempt when the first request’s preflight rejects", async ({
  orm,
  transact,
}) => {
  const repository = moduleBuildsRepository(orm);
  const approval = await repository.approve(buildApproval());
  const input = { approvedBuildId: approval.id };
  const entered = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  const refusal = async () => {
    entered.resolve();
    await resume.promise;
    throw new Error("Preflight failed");
  };
  const deps = { ...buildApprovalDependencies(orm, transact), releaseIdentity: image };
  const first = createBuildApprovals({
    ...deps,
    releaseCapability: { transact, refusal, readBackup: () => Promise.resolve(null) },
  }).releaseBuild(OWNER, input);
  const second = createBuildApprovals({ ...deps, releaseCapability: { ...available, transact } });
  try {
    await Promise.race([
      entered.promise,
      first.then(() => {
        throw new Error("First request skipped preflight");
      }),
    ]);
    const winner = await second.releaseBuild(OWNER, input);
    expect(winner.created).toBe(true);
    expect(winner.attempt.phase).toBe("RELEASE_REQUESTED");
    resume.resolve();
    await expect(first).resolves.toEqual({ attempt: winner.attempt, created: false });
    expect(await repository.findApproval(approval.id)).toEqual(winner.attempt);
  } finally {
    resume.resolve();
    await Promise.allSettled([first]);
  }
});

test("propagates an unexpected preflight error and preserves the approval", async ({
  orm,
  transact,
}) => {
  const repository = moduleBuildsRepository(orm);
  const approval = await repository.approve(buildApproval());
  const failure = new Error("Preflight failed");
  const approvals = createBuildApprovals({
    ...buildApprovalDependencies(orm, transact),
    releaseIdentity: image,
    releaseCapability: {
      transact,
      refusal: () => Promise.reject(failure),
      readBackup: () => Promise.resolve(null),
    },
  });

  await expect(approvals.releaseBuild(OWNER, { approvedBuildId: approval.id })).rejects.toBe(
    failure,
  );
  expect(await repository.findApproval(approval.id)).toEqual(approval);
});
