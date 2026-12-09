import { randomUUID } from "node:crypto";
import { sql, type Orm, type Transact } from "@getbroccoli/sdk/db";
import type { RecordOperation } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  actingAs,
  ADMIN,
  availableReleaseCapability,
  buildApprovalDependencies,
  confirmedBuild,
  EMPLOYEE,
  EXAMPLE_RECORD,
  expect,
  OWNER,
  recordHistory,
  seedBuildApproval,
  seedRequestedRelease,
  SETUP_EXTERNAL_AGENT,
  SETUP_HOLDER,
  signedIn,
  SYSTEM,
  test,
  testLiveImage,
} from "#test/support";
import { moduleBuildsRepository } from "../db";
import { createBuildApprovals } from "./buildApprovals";

const now = new Date("2026-12-08T12:00:00Z");
const firstPackage = "sha256:" + "a".repeat(64);
const secondPackage = "sha256:" + "b".repeat(64);
const notCurrent =
  "Live no longer runs this release. Open Revert again to see the current release.";
const stale =
  "Live’s recorded changes have changed since you reviewed them. Open Revert again to review them.";
const noBackup = "The backup taken before this release is unavailable, so it can’t be reverted.";
const inProgress = "Another build is being released.";

test("shows the owner the release, the previous build and the changes recorded since", async ({
  orm,
  transact,
}) => {
  const { first, second } = await liveWithTwoReleases(orm);
  const [line] = await appendHistory(transact, "CREATED");

  expect(await reverts(orm, transact).revertPreview(OWNER, second.releaseId!)).toEqual({
    release: second,
    previousBuild: first.build,
    evidence: line!.id,
    changes: [{ recordType: "example", created: 1, updated: 0, deleted: 0, createdThenDeleted: 0 }],
    refusal: null,
  });
});

test("requires the owner's own session before reading a release or checking capability", async ({
  orm,
  transact,
}) => {
  const service = reverts(orm, transact, {
    transact,
    refusal: () => Promise.reject(new Error("Unexpected preflight")),
    readBackup: () => Promise.reject(new Error("Unexpected backup read")),
  });
  const input = { releaseId: "invalid", evidence: "1", acknowledged: true };
  const requests = (ctx: SecurityContext) => [
    service.revertPreview(ctx, input.releaseId),
    service.revertRelease(ctx, input),
  ];

  for (const request of requests(actingAs(orm, { actor: OWNER, employeeId: randomUUID() }))) {
    await expect(request).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Stop acting as someone else to do this.",
    });
  }
  for (const ctx of [
    ADMIN,
    EMPLOYEE,
    SETUP_HOLDER,
    SETUP_EXTERNAL_AGENT,
    SYSTEM,
    ownerAgent(orm, ["broccoli:read"]),
    ownerAgent(orm, ["broccoli:read", "broccoli:write"]),
  ]) {
    for (const request of requests(ctx)) {
      await expect(request).rejects.toMatchObject({
        code: "FORBIDDEN",
        message: "Only the owner can revert a release.",
      });
    }
  }
});

test("reports invalid and unknown release IDs to the owner", async ({ orm, transact }) => {
  const service = reverts(orm, transact);
  for (const releaseId of ["invalid", randomUUID()]) {
    await expect(service.revertPreview(OWNER, releaseId)).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "This release doesn't exist.",
    });
  }
});

test("records one revert request and returns the same request on a retry", async ({
  orm,
  transact,
}) => {
  const { second } = await liveWithTwoReleases(orm);
  const service = reverts(orm, transact);
  const { evidence } = await service.revertPreview(OWNER, second.releaseId!);
  const input = { releaseId: second.releaseId!, evidence, acknowledged: true };

  const requested = await service.revertRelease(OWNER, input);

  expect(requested).toEqual({
    created: true,
    release: {
      ...second,
      revert: {
        requestedBy: OWNER.user!.userId,
        requestedAt: now.toISOString(),
        evidence,
        refusal: null,
        revertedAt: null,
      },
    },
  });
  expect(await service.revertRelease(OWNER, input)).toEqual({ ...requested, created: false });
  expect(await moduleBuildsRepository(orm).findApproval(second.id)).toEqual(requested.release);
});

test("refuses a preview made stale by another edit that keeps the counts equal", async ({
  orm,
  transact,
}) => {
  const { second } = await liveWithTwoReleases(orm);
  await appendHistory(transact, "UPDATED");
  const service = reverts(orm, transact);
  const { evidence } = await service.revertPreview(OWNER, second.releaseId!);
  await appendHistory(transact, "UPDATED");

  await expect(
    service.revertRelease(OWNER, { releaseId: second.releaseId!, evidence, acknowledged: true }),
  ).rejects.toMatchObject({ code: "CONFLICT", message: stale });
  expect(await moduleBuildsRepository(orm).findApproval(second.id)).toEqual(second);
});

test("refuses a confirmation without the acknowledgement", async ({ orm, transact }) => {
  const { second } = await liveWithTwoReleases(orm);
  const service = reverts(orm, transact);
  const { evidence } = await service.revertPreview(OWNER, second.releaseId!);

  await expect(
    service.revertRelease(OWNER, { releaseId: second.releaseId!, evidence, acknowledged: false }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "Confirm that the listed changes will be lost before reverting.",
  });
  expect(await moduleBuildsRepository(orm).findApproval(second.id)).toEqual(second);
});

test("refuses a release that live no longer runs", async ({ orm, transact }) => {
  const { first } = await liveWithTwoReleases(orm);
  const service = reverts(orm, transact);
  const preview = await service.revertPreview(OWNER, first.releaseId!);

  expect(preview.refusal).toBe(notCurrent);
  await expect(
    service.revertRelease(OWNER, {
      releaseId: first.releaseId!,
      evidence: preview.evidence,
      acknowledged: true,
    }),
  ).rejects.toMatchObject({ code: "CONFLICT", message: notCurrent });
  expect(await moduleBuildsRepository(orm).findApproval(first.id)).toEqual(first);
});

test("refuses a revert while another build's release is pending", async ({ orm, transact }) => {
  const { second } = await liveWithTwoReleases(orm);
  const service = reverts(orm, transact);
  const { evidence } = await service.revertPreview(OWNER, second.releaseId!);
  await seedRequestedRelease(orm, second, ["sha256:" + "c".repeat(64)]);

  await expect(
    service.revertRelease(OWNER, { releaseId: second.releaseId!, evidence, acknowledged: true }),
  ).rejects.toMatchObject({ code: "CONFLICT", message: inProgress });
  expect(await moduleBuildsRepository(orm).findApproval(second.id)).toEqual(second);
});

test("refuses a release request while a revert is pending", async ({ orm, transact }) => {
  const { second } = await liveWithTwoReleases(orm);
  const approved = await seedBuildApproval(
    orm,
    [firstPackage, secondPackage, "sha256:" + "c".repeat(64)],
    {
      baseReleasedBuildId: second.id,
      baseBuildDigest: second.buildDigest,
    },
  );
  const service = reverts(orm, transact);
  const { evidence } = await service.revertPreview(OWNER, second.releaseId!);
  await service.revertRelease(OWNER, {
    releaseId: second.releaseId!,
    evidence,
    acknowledged: true,
  });

  await expect(service.releaseBuild(OWNER, { approvedBuildId: approved.id })).rejects.toMatchObject(
    { code: "CONFLICT", message: inProgress },
  );
  expect(await moduleBuildsRepository(orm).findApproval(approved.id)).toEqual(approved);
});

test("refuses a release built on a different image than live runs", async ({ orm, transact }) => {
  const { second } = await liveWithTwoReleases(orm);
  const service = createBuildApprovals({
    ...buildApprovalDependencies(orm, transact),
    releaseIdentity: "sha256:" + "9".repeat(64),
    releaseCapability: availableReleaseCapability(transact),
    clock: () => now,
  });
  const { evidence } = await service.revertPreview(OWNER, second.releaseId!);

  await expect(
    service.revertRelease(OWNER, { releaseId: second.releaseId!, evidence, acknowledged: true }),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Live runs a different Broccoli image than this release, so it can’t be reverted.",
  });
  expect(await moduleBuildsRepository(orm).findApproval(second.id)).toEqual(second);
});

test("refuses when the backup taken before the release is gone", async ({ orm, transact }) => {
  const { second } = await liveWithTwoReleases(orm);
  const service = reverts(orm, transact, {
    ...availableReleaseCapability(transact),
    readBackup: () => Promise.resolve(null),
  });
  const preview = await service.revertPreview(OWNER, second.releaseId!);

  expect(preview.refusal).toBe(noBackup);
  await expect(
    service.revertRelease(OWNER, {
      releaseId: second.releaseId!,
      evidence: preview.evidence,
      acknowledged: true,
    }),
  ).rejects.toMatchObject({ code: "CONFLICT", message: noBackup });
  expect(await moduleBuildsRepository(orm).findApproval(second.id)).toEqual(second);
});

test("accepts a new request after a refused revert", async ({ orm, transact }) => {
  const { second } = await liveWithTwoReleases(orm);
  const service = reverts(orm, transact);
  const { evidence } = await service.revertPreview(OWNER, second.releaseId!);
  const input = { releaseId: second.releaseId!, evidence, acknowledged: true };
  await service.revertRelease(OWNER, input);
  await orm.execute(sql`
    update module_builds set revert = jsonb_set(revert, '{refusal}', '"CHANGED_AFTER_CONFIRMATION"')
    where id = ${second.id}`);

  expect(await service.revertRelease(OWNER, input)).toMatchObject({
    created: true,
    release: { revert: { evidence, refusal: null, revertedAt: null } },
  });
});

test("refuses where the installation cannot release builds", async ({ orm, transact }) => {
  const { second } = await liveWithTwoReleases(orm);
  const service = createBuildApprovals({
    ...buildApprovalDependencies(orm, transact),
    releaseIdentity: testLiveImage.releaseIdentity,
    clock: () => now,
  });

  await expect(
    service.revertRelease(OWNER, {
      releaseId: second.releaseId!,
      evidence: "0",
      acknowledged: true,
    }),
  ).rejects.toMatchObject({
    code: "UNAVAILABLE",
    message: "This installation cannot release builds.",
  });
  expect(await moduleBuildsRepository(orm).findApproval(second.id)).toEqual(second);
});

/** Two confirmed releases; the second was backed up after the history recorded so far. */
async function liveWithTwoReleases(orm: Orm) {
  const first = await seedBuildApproval(orm, [firstPackage], confirmedBuild(1n));
  const second = await seedBuildApproval(orm, [firstPackage, secondPackage], {
    ...confirmedBuild(2n),
    baseReleasedBuildId: first.id,
    baseBuildDigest: first.buildDigest,
    historyCutoff: await recordHistory.readWatermark(orm),
  });
  return { first, second };
}

function reverts(
  orm: Orm,
  transact: Transact,
  releaseCapability = availableReleaseCapability(transact),
) {
  return createBuildApprovals({
    ...buildApprovalDependencies(orm, transact),
    releaseIdentity: testLiveImage.releaseIdentity,
    releaseCapability,
    clock: () => now,
  });
}

function appendHistory(transact: Transact, operation: RecordOperation) {
  return transact((tx) =>
    recordHistory.append(OWNER, tx, {
      recordType: "example",
      operation,
      cause: { kind: "EDITED_DIRECTLY" },
      records: [EXAMPLE_RECORD],
    }),
  );
}

function ownerAgent(orm: Orm, scopes: string[]) {
  return signedIn(orm, {
    profiles: ["OWNER"],
    employeeId: null,
    agentConnection: { id: randomUUID(), scopes },
  });
}
