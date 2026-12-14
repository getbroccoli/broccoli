import { randomUUID } from "node:crypto";
import type { Orm, Transact } from "@getbroccoli/sdk/db";

import { createLogger } from "../../src/core/logger";
import { buildDigest, type SandboxBuild } from "../../src/core/sandboxes";
import { modulePackageCatalog } from "../../src/modules/modulePackages";
import { claimFreshPackageRun, demoSandbox, type SandboxLive } from "./sandboxes";
import { OWNER, SYSTEM } from "./testSecurityContext";

export const testedBuild = {
  release: "1.0",
  releaseIdentity: "sha256:" + "1".repeat(64),
  packages: ["sha256:" + "b".repeat(64), "sha256:" + "a".repeat(64)],
};

/** A ready run with one candidate module and the input to publish it. */
export async function readyRun(live: SandboxLive) {
  const { releaseIdentity } = testedBuild;
  const { claim, service, control, receipt } = await claimFreshPackageRun(live, releaseIdentity);
  await control.acknowledgeMigration(SYSTEM, claim.credential, receipt);
  await control.reportRunState(SYSTEM, claim.credential, { state: "READY", releaseIdentity });
  const input = { sandboxId: claim.sandboxId, runId: claim.id, buildDigest: receipt.buildDigest };
  return { input, service };
}

export function buildApproval(build: SandboxBuild & { releaseIdentity: string } = testedBuild) {
  return {
    id: randomUUID(),
    testedInRun: randomUUID(),
    build,
    buildDigest: buildDigest(build),
    baseBuildDigest: buildDigest({ ...build, packages: [] }),
    sandboxName: demoSandbox.name,
    startingData: demoSandbox.startingData,
    startedByAgent: true,
    approvedAt: new Date("2026-11-30T00:00:00Z"),
    approvedBy: OWNER.user!.userId,
    module: "acme.example",
    version: "0.1.0",
  };
}

export function buildApprovalDependencies(orm: Orm, transact: Transact) {
  return {
    orm,
    transact,
    logger: createLogger("silent"),
    packages: modulePackageCatalog,
    release: testedBuild.release,
  };
}
