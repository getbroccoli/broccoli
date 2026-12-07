import type { Logger } from "@broccoli/sdk";
import type { Orm } from "@broccoli/sdk/db";

import { type ModuleBuild, moduleBuildsRepository, readReleaseOverview } from "../db";
import type { SandboxBuild } from "../domain";
import {
  type EffectiveLiveBuild,
  LiveBuildRefused,
  type LiveImage,
  matchesBaseline,
  projectEffectiveLiveBuild,
  verifiedBuildOf,
} from "./buildBaseline";
import {
  readReleasePreflight,
  type ReleaseCapability,
  RELEASE_UNAVAILABLE,
} from "./buildReleasePreflight";

/** Owner readback keeps current confirmed provenance separate from the newest attempt. */
export interface BuildReleaseReadback {
  confirmed: ModuleBuild | null;
  liveBuild: SandboxBuild | null;
  attempt: ModuleBuild | null;
  refusal: string | null;
  canRequest(approval: ModuleBuild): boolean;
}

export async function readBuildRelease({
  orm,
  image,
  releaseCapability,
  logger,
}: {
  orm: Orm;
  image: LiveImage;
  releaseCapability?: ReleaseCapability;
  logger: Logger;
}): Promise<BuildReleaseReadback> {
  const preflight = await readReleasePreflight(image.releaseIdentity, releaseCapability);
  const { latest, pending, attempt } = await readReleaseOverview(orm);
  const live = projectOverview(image, latest);
  if ("error" in preflight) {
    logger.warn({ outcome: "PREFLIGHT_FAILED" }, "Build release readback unavailable");
  }
  const capabilityRefusal = "error" in preflight ? RELEASE_UNAVAILABLE : preflight.refusal;
  const confirmed = live instanceof LiveBuildRefused ? null : live.confirmed;
  const refusal = capabilityRefusal ?? (live instanceof LiveBuildRefused ? live.message : null);
  return {
    confirmed,
    liveBuild: live instanceof LiveBuildRefused ? null : live.build,
    attempt,
    refusal,
    canRequest: (approval) =>
      refusal === null &&
      pending === null &&
      !(live instanceof LiveBuildRefused) &&
      canStartReleaseAttempt(approval) &&
      releaseTargetRefusal(approval, live) === null,
  };
}

export function canStartReleaseAttempt(approval: ModuleBuild): boolean {
  return (
    approval.activationOrder === null &&
    approval.releasedAt === null &&
    ((approval.phase === null && approval.releaseId === null) ||
      (approval.phase === "RELEASE_REFUSED" && approval.releaseId !== null))
  );
}

export function releaseTargetRefusal(
  approval: ModuleBuild,
  live: EffectiveLiveBuild,
): string | null {
  const target = verifiedBuildOf(approval);
  if (!target) {
    return "This approval doesn’t match the build it records. Run a new sandbox test and approve that build.";
  }
  if (
    target.releaseIdentity !== live.build.releaseIdentity ||
    !matchesBaseline(approval, live.baseline)
  ) {
    return "Live’s build has changed. Run and approve the build again.";
  }
  return null;
}

export async function readBuildReleaseAttempt(
  orm: Orm,
  approvedBuildId: string,
): Promise<ModuleBuild | null> {
  const approval = await moduleBuildsRepository(orm).findApproval(approvedBuildId);
  return approval?.releaseId && approval.phase ? approval : null;
}

function projectOverview(image: LiveImage, latest: ModuleBuild | null) {
  try {
    return projectEffectiveLiveBuild(image, latest);
  } catch (error) {
    if (error instanceof LiveBuildRefused) return error;
    throw error;
  }
}
