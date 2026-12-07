import type { Logger } from "@broccoli/sdk";
import type { Orm } from "@broccoli/sdk/db";

import { type ModuleBuild, moduleBuildsRepository } from "../db";
import {
  type EffectiveLiveBuild,
  effectiveLiveBuildOf,
  LiveBuildRefused,
  type LiveImage,
  matchesBaseline,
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
  attempt: ModuleBuild | null;
  refusal: string | null;
  canRequest(approval: ModuleBuild): boolean;
}

export async function readBuildRelease({
  orm,
  image,
  releaseCapability,
  logger,
  approvedBuildId,
}: {
  orm: Orm;
  image: LiveImage;
  releaseCapability?: ReleaseCapability;
  logger: Logger;
  approvedBuildId?: string;
}): Promise<BuildReleaseReadback> {
  const builds = moduleBuildsRepository(orm);
  const [live, pending, preflight] = await Promise.all([
    effectiveLiveBuildOf(orm, image).catch((error: unknown) => {
      if (error instanceof LiveBuildRefused) return error;
      throw error;
    }),
    builds.pendingRelease(),
    readReleasePreflight(image.releaseIdentity, releaseCapability),
  ]);
  const attempt = approvedBuildId
    ? persistedAttempt(await builds.findApproval(approvedBuildId))
    : (pending ?? (await builds.latestReleaseAttempt()));
  if ("error" in preflight) {
    logger.warn({ outcome: "PREFLIGHT_FAILED" }, "Build release readback unavailable");
  }
  const capabilityRefusal = "error" in preflight ? RELEASE_UNAVAILABLE : preflight.refusal;
  const confirmed = live instanceof LiveBuildRefused ? null : live.confirmed;
  const refusal = capabilityRefusal ?? (live instanceof LiveBuildRefused ? live.message : null);
  return {
    confirmed,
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

function persistedAttempt(approval: ModuleBuild | null) {
  return approval?.releaseId && approval.phase ? approval : null;
}
