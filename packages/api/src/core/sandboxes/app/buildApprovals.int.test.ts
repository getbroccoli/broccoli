import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Orm } from "@getbroccoli/sdk/db";
import {
  actingAs,
  ADMIN,
  buildApprovalDependencies,
  claimFreshPackageRun,
  EMPLOYEE,
  expect,
  OWNER,
  sandboxTest,
  test,
  SETUP_EXTERNAL_AGENT,
  SETUP_HOLDER,
  signedIn,
  SYSTEM,
} from "#test/support";
import { moduleBuildsRepository, sandboxRuns } from "../db";
import { createBuildApprovals } from "./buildApprovals";

const image = "sha256:" + "1".repeat(64);
const other = "sha256:" + "2".repeat(64);
const changed =
  "This sandbox run changed or ended. Review the current run or start a new sandbox test.";
const freshTest =
  "Start a new sandbox with this build on the current live release before approving it.";
const unwitnessed =
  "This run has no trusted package migration evidence. Start a new sandbox test with packages that declare their migrations.";

sandboxTest.for([
  { reason: "missing baseline", message: freshTest },
  { reason: "stale baseline", message: freshTest },
  { reason: "different image", message: freshTest, releaseIdentity: other },
  { reason: "unidentified live image", message: freshTest, releaseIdentity: undefined },
  { reason: "wrong digest", message: changed },
  { reason: "superseded", message: changed },
  { reason: "not READY", message: changed },
  { reason: "not APPLIED", message: changed },
  { reason: "count only", message: unwitnessed },
  { reason: "reclaimed", message: unwitnessed },
])("refuses approval of a package build with $reason", async (row, { live, orm }) => {
  const { reason, message } = row;
  const { claim, service, control, receipt } = await claimFreshPackageRun(live, image);
  const input = { sandboxId: claim.sandboxId, runId: claim.id, buildDigest: receipt.buildDigest };
  if (reason !== "count only") {
    expect(await control.acknowledgeMigration(SYSTEM, claim.credential, receipt)).toBe(true);
  }
  let credential = claim.credential;
  if (reason === "reclaimed") {
    expect(
      await control.reportRunState(SYSTEM, credential, { state: "READY", releaseIdentity: image }),
    ).toBe(true);
    const next = await control.claim(SYSTEM, "AGENT", image);
    expect(next?.id).toBe(claim.id);
    expect(next!.credential).not.toBe(credential);
    credential = next!.credential;
  }
  if (reason !== "not READY") {
    expect(
      await control.reportRunState(SYSTEM, credential, {
        state: "READY",
        releaseIdentity: image,
        journals: [{ journal: "example_migrations", applied: 1 }],
      }),
    ).toBe(true);
  }

  const run = eq(sandboxRuns.id, claim.id);
  if (reason === "missing baseline" || reason === "stale baseline") {
    await orm
      .update(sandboxRuns)
      .set({ baseBuildDigest: reason === "missing baseline" ? null : other })
      .where(run);
  }
  if (reason === "not APPLIED") await orm.update(sandboxRuns).set({ migrations: null }).where(run);
  if (reason === "wrong digest") input.buildDigest = other;
  if (reason === "superseded") {
    const next = await service.update(live.agent, { sandboxId: claim.sandboxId, packageIds: [] });
    expect(next.runId).not.toBe(claim.id);
  }

  const approvals = createBuildApprovals({
    ...live.dependencies,
    releaseIdentity: "releaseIdentity" in row ? row.releaseIdentity : image,
  });
  if (reason !== "superseded") {
    const review = await approvals.approvalForSandbox(live.owner, input.sandboxId, claim.id);
    expect.soft(review).toMatchObject({
      run: { id: claim.id, buildDigest: receipt.buildDigest },
      approval: null,
      refusal: reason === "wrong digest" ? null : message,
    });
  }
  await expect(approvals.approveBuild(live.owner, input)).rejects.toMatchObject({
    code: "CONFLICT",
    message,
  });
});

test.for(["owner's write agent", "system"])(
  "refuses the %s before looking up an approval",
  async (caller, { orm, transact }) => {
    const approvals = createBuildApprovals(buildApprovalDependencies(orm, transact));
    const input = { sandboxId: randomUUID(), runId: randomUUID(), buildDigest: image };
    await expect(
      approvals.approveBuild(
        caller === "system" ? SYSTEM : ownerAgent(orm, ["broccoli:read", "broccoli:write"]),
        input,
      ),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  },
);

sandboxTest.for(["run ends", "sandbox is deleted"])(
  "requests the exact approved build after its %s",
  async (source, { live, orm }) => {
    const { claim, service, control, receipt } = await claimFreshPackageRun(live, image);
    expect(await control.acknowledgeMigration(SYSTEM, claim.credential, receipt)).toBe(true);
    expect(
      await control.reportRunState(SYSTEM, claim.credential, {
        state: "READY",
        releaseIdentity: image,
      }),
    ).toBe(true);
    const deps = { ...live.dependencies, releaseIdentity: image };
    const approval = await createBuildApprovals({
      ...deps,
      clock: () => new Date("2026-12-01T10:00:00Z"),
    }).approveBuild(live.owner, {
      sandboxId: claim.sandboxId,
      runId: claim.id,
      buildDigest: receipt.buildDigest,
    });
    await live.end(claim.id);
    if (source === "sandbox is deleted")
      await service.delete(live.owner, { sandboxId: claim.sandboxId });
    const now = new Date("2026-12-07T10:00:00Z");
    const approvals = createBuildApprovals({
      ...deps,
      releaseCapability: {
        transact: deps.transact,
        refusal: () => Promise.resolve(null),
        readBackup: () => Promise.resolve(null),
      },
      clock: () => now,
    });

    const result = await approvals.releaseBuild(live.owner, { approvedBuildId: approval.id });

    expect(z.uuid().safeParse(result.attempt.releaseId).success).toBe(true);
    expect(result).toEqual({
      created: true,
      attempt: {
        ...approval,
        releaseId: result.attempt.releaseId,
        releaseRequestedBy: live.owner.user!.userId,
        releaseRequestedAt: now,
        phase: "RELEASE_REQUESTED",
        failure: null,
        activationOrder: null,
        releasedAt: null,
      },
    });
    expect(await moduleBuildsRepository(orm).approvals(2)).toEqual([result.attempt]);
  },
);

test("requires the owner's own session before looking up a release or checking capability", async ({
  orm,
  transact,
}) => {
  const approvals = createBuildApprovals({
    ...buildApprovalDependencies(orm, transact),
    releaseIdentity: image,
    releaseCapability: {
      transact,
      refusal: () => Promise.reject(new Error("Unexpected preflight")),
      readBackup: () => Promise.resolve(null),
    },
  });
  const input = { approvedBuildId: "invalid" };
  const acting = actingAs(orm, { actor: OWNER, employeeId: randomUUID() });
  await expect(approvals.releaseBuild(acting, input)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });

  for (const ctx of [
    ADMIN,
    EMPLOYEE,
    SETUP_HOLDER,
    SETUP_EXTERNAL_AGENT,
    SYSTEM,
    ownerAgent(orm, ["broccoli:read"]),
    ownerAgent(orm, ["broccoli:read", "broccoli:write"]),
  ]) {
    await expect(approvals.releaseBuild(ctx, input)).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Only the owner can release a build.",
    });
  }
});

test("reports invalid and unknown approval IDs to the owner even without release capability", async ({
  orm,
  transact,
}) => {
  const approvals = createBuildApprovals(buildApprovalDependencies(orm, transact));
  for (const approvedBuildId of ["invalid", randomUUID()]) {
    await expect(approvals.releaseBuild(OWNER, { approvedBuildId })).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "This approval doesn't exist.",
    });
  }
});

function ownerAgent(orm: Orm, scopes: string[]) {
  return signedIn(orm, {
    profiles: ["OWNER"],
    employeeId: null,
    agentConnection: { id: randomUUID(), scopes },
  });
}
