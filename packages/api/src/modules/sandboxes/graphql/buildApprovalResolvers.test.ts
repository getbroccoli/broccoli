import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";

import { buildApproval, createGraphqlContext, OWNER } from "#test/support";

import type { ModuleBuild } from "../../../core/sandboxes";
import { buildApprovalResolvers } from "./buildApprovalResolvers";

it("returns false for a pending approval without consulting the release service", async () => {
  const approval = pendingApproval(buildApproval().approvedBy);
  const { ApprovedSandboxBuild } = buildApprovalResolvers(undefined);

  await expect(
    ApprovedSandboxBuild.canRelease(approval, {}, createGraphqlContext(OWNER)),
  ).resolves.toBe(false);
});

it("tells the owner they approved a build they approved", () => {
  const approval = pendingApproval(OWNER.user!.userId);
  const { ApprovedSandboxBuild } = buildApprovalResolvers(undefined);

  expect(ApprovedSandboxBuild.approvedByViewer(approval, {}, createGraphqlContext(OWNER))).toBe(
    true,
  );
});

it("tells the owner they did not approve a build someone else approved", () => {
  const approval = pendingApproval(randomUUID());
  const { ApprovedSandboxBuild } = buildApprovalResolvers(undefined);

  expect(ApprovedSandboxBuild.approvedByViewer(approval, {}, createGraphqlContext(OWNER))).toBe(
    false,
  );
});

function pendingApproval(approvedBy: string): ModuleBuild {
  return {
    ...buildApproval(),
    approvedBy,
    baseReleasedBuildId: null,
    releaseId: randomUUID(),
    releaseRequestedBy: approvedBy,
    releaseRequestedAt: new Date("2026-01-02T10:00:00Z"),
    phase: "RELEASE_REQUESTED",
    failure: null,
    failedMigration: null,
    activationOrder: null,
    releasedAt: null,
    historyCutoff: null,
    revert: null,
  };
}
