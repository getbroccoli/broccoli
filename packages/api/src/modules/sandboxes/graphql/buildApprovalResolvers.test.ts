import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";

import { buildApproval, createGraphqlContext, OWNER } from "#test/support";

import type { ModuleBuild } from "../../../core/sandboxes";
import { buildApprovalResolvers } from "./buildApprovalResolvers";

it("returns false for a pending approval without consulting the release service", async () => {
  const approved = buildApproval();
  const approval: ModuleBuild = {
    ...approved,
    baseReleasedBuildId: null,
    releaseId: randomUUID(),
    releaseRequestedBy: approved.approvedBy,
    releaseRequestedAt: new Date("2026-01-02T10:00:00Z"),
    phase: "RELEASE_REQUESTED",
    failure: null,
    failedMigration: null,
    activationOrder: null,
    releasedAt: null,
    historyCutoff: null,
    revert: null,
  };
  const { ApprovedSandboxBuild } = buildApprovalResolvers(undefined);

  await expect(
    ApprovedSandboxBuild.canRelease(approval, {}, createGraphqlContext(OWNER)),
  ).resolves.toBe(false);
});
