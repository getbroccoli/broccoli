import { z } from "zod";
import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import { isUniqueViolation, type Orm, type Transact, type Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { createRecordHistoryService, type RecordTypeChanges } from "../../records";
import { type ModuleBuild, moduleBuildsRepository, ONE_RELEASE_IN_PROGRESS } from "../db";
import {
  backupIdentity,
  type BackupIdentity,
  isPendingRevert,
  type ReleaseRevert,
  requireBuildOwner,
  type SandboxBuild,
} from "../domain";
import type { LiveImage } from "./buildBaseline";
import {
  readReleasePreflight,
  type ReleaseCapability,
  RELEASE_UNAVAILABLE,
} from "./buildReleasePreflight";
import { RELEASE_IN_PROGRESS } from "./publishRequest";

export interface ReleaseRevertInput {
  releaseId: string;
  evidence: string;
  acknowledged: boolean;
}

/** What live would lose by reverting a release, before the owner confirms. */
export interface ReleaseRevertPreview {
  release: ModuleBuild;
  previousBuild: SandboxBuild;
  /** The history watermark the owner reviewed; confirmation passes it back unchanged. */
  evidence: string;
  /** Null when the release has no history cutoff, so the changes can't be counted. */
  changes: RecordTypeChanges[] | null;
  refusal: string | null;
}

/** The owner-only preview and request of a revert, against live's release state. */
export interface BuildRevert {
  preview: (ctx: SecurityContext, releaseId: string) => Promise<ReleaseRevertPreview>;
  request: (
    ctx: SecurityContext,
    input: ReleaseRevertInput,
  ) => Promise<{ release: ModuleBuild; created: boolean }>;
}

export function createBuildRevert({
  orm,
  transact,
  image,
  releaseCapability,
  logger,
  clock = () => new Date(),
}: {
  orm: Orm;
  transact: Transact;
  image: LiveImage;
  releaseCapability?: ReleaseCapability;
  logger: Logger;
  clock?: () => Date;
}): BuildRevert {
  const revertTransact = releaseCapability?.transact ?? transact;

  return {
    preview: async (ctx, releaseId) => {
      requireBuildOwner(ctx, ONLY_THE_OWNER);
      await readRelease(orm, releaseId);
      const preflight = await readReleasePreflight(image.releaseIdentity, releaseCapability);
      const capabilityRefusal = refusalOfPreflight(preflight);
      return revertTransact(async (tx) => {
        const builds = moduleBuildsRepository(tx);
        await builds.lockReleases();
        const release = await readRelease(tx, releaseId);
        const previousBuild = await previousBuildOf(tx, release, image);
        const { watermark, changes } = await recordHistory.readChangesSince(
          tx,
          release.historyCutoff,
        );
        const refusal =
          capabilityRefusal ??
          (releaseCapability
            ? await targetRefusal(tx, release, previousBuild, image, releaseCapability)
            : UNAVAILABLE);
        return {
          release,
          previousBuild,
          evidence: String(watermark),
          changes,
          refusal: refusal?.message ?? null,
        };
      });
    },

    request: async (ctx, input) => {
      const owner = requireBuildOwner(ctx, ONLY_THE_OWNER);
      if (input.acknowledged !== true) throw notAcknowledged();
      const seen = await readRelease(orm, input.releaseId);
      if (isPendingRevert(seen.revert) || seen.phase === "RELEASE_REVERTED") {
        return { release: seen, created: false };
      }
      const refuse = (refusal: RevertRefusal) => {
        logger.warn(
          { releaseId: input.releaseId, buildId: seen.id, reason: refusal.reason },
          "Release revert refused",
        );
        return new ApplicationError(refusal.code, refusal.message);
      };
      const capability = await capabilityForRevert(image, releaseCapability, refuse);
      const result = await capability
        .transact(async (tx) => {
          const builds = moduleBuildsRepository(tx);
          await builds.lockReleases();
          const release = await readRelease(tx, input.releaseId);
          if (isPendingRevert(release.revert) || release.phase === "RELEASE_REVERTED") {
            return { release, created: false };
          }
          const previousBuild = await previousBuildOf(tx, release, image);
          const target = await targetRefusal(tx, release, previousBuild, image, capability);
          if (target) throw refuse(target);
          const watermark = await recordHistory.readWatermark(tx);
          if (String(watermark) !== input.evidence) throw refuse(STALE);
          const updated = await builds.requestRevert(
            release.id,
            pendingRevertRequest(owner.userId, input.evidence, clock()),
          );
          if (!updated) throw new Error("Release revert request changed");
          return { release: updated, created: true };
        })
        .catch((error: unknown) => {
          if (isUniqueViolation(error, ONE_RELEASE_IN_PROGRESS)) throw refuse(IN_PROGRESS);
          throw error;
        });
      if (result.created) {
        logger.info(
          { releaseId: input.releaseId, buildId: result.release.id, requestedBy: owner.userId },
          "Release revert requested",
        );
      }
      return result;
    },
  };
}

const recordHistory = createRecordHistoryService();
const identifier = z.uuid();

interface RevertRefusal {
  code: "CONFLICT" | "UNAVAILABLE";
  reason: string;
  message: string;
}

const NOT_LIVE: RevertRefusal = {
  code: "CONFLICT",
  reason: "RELEASE_NOT_LIVE",
  message: "This version is no longer the live one. Open Undo again to see what is live now.",
};
const IN_PROGRESS: RevertRefusal = {
  code: "CONFLICT",
  reason: "RELEASE_IN_PROGRESS",
  message: RELEASE_IN_PROGRESS,
};
const IMAGE_CHANGED: RevertRefusal = {
  code: "CONFLICT",
  reason: "IMAGE_CHANGED",
  message:
    "Broccoli has been updated since the earlier version, so this can’t be undone. Ask your agent to publish a fix instead.",
};
const NO_BACKUP: RevertRefusal = {
  code: "CONFLICT",
  reason: "PREVIOUS_BACKUP_UNAVAILABLE",
  message:
    "The backup taken before this version went live is gone, so this can’t be undone. Ask your agent to publish a fix instead.",
};
const STALE: RevertRefusal = {
  code: "CONFLICT",
  reason: "CHANGED_AFTER_CONFIRMATION",
  message:
    "Your team changed something since you opened this. Open Undo again to see what would be lost.",
};
const UNAVAILABLE: RevertRefusal = {
  code: "UNAVAILABLE",
  reason: "RELEASE_UNAVAILABLE",
  message: RELEASE_UNAVAILABLE,
};

/** The owner-only preview and revert request both require the owner's own session. */
const ONLY_THE_OWNER = "Only the owner can undo a publish.";

async function capabilityForRevert(
  image: LiveImage,
  releaseCapability: ReleaseCapability | undefined,
  refuse: (refusal: RevertRefusal) => ApplicationError,
): Promise<ReleaseCapability> {
  if (!releaseCapability) throw refuse(UNAVAILABLE);
  const preflight = await readReleasePreflight(image.releaseIdentity, releaseCapability);
  const refusal = refusalOfPreflight(preflight);
  if (refusal) throw refuse(refusal);
  return releaseCapability;
}

function refusalOfPreflight(
  preflight: { refusal: string | null } | { error: unknown },
): RevertRefusal | null {
  if ("error" in preflight) return UNAVAILABLE;
  return preflight.refusal === null
    ? null
    : { code: "UNAVAILABLE", reason: "RELEASE_UNAVAILABLE", message: preflight.refusal };
}

async function readRelease(db: Orm | Tx, releaseId: string): Promise<ModuleBuild> {
  const id = identifier.safeParse(releaseId);
  if (!id.success) throw releaseNotFound();
  const release = await moduleBuildsRepository(db).findRelease(id.data);
  if (!release) throw releaseNotFound();
  return release;
}

async function previousBuildOf(
  db: Orm | Tx,
  release: ModuleBuild,
  image: LiveImage,
): Promise<SandboxBuild> {
  if (!release.baseReleasedBuildId) return { ...image, packages: [] };
  const base = await moduleBuildsRepository(db).findApproval(release.baseReleasedBuildId);
  if (!base) throw new Error("Release base build is missing");
  return base.build;
}

async function targetRefusal(
  tx: Tx,
  release: ModuleBuild,
  previousBuild: SandboxBuild,
  image: LiveImage,
  capability: Pick<ReleaseCapability, "readBackup">,
): Promise<RevertRefusal | null> {
  const builds = moduleBuildsRepository(tx);
  const latest = await builds.latestActivation();
  if (release.phase !== "RELEASED" || latest?.id !== release.id) return NOT_LIVE;
  if ((await builds.pendingRelease()) || (await builds.pendingRevert())) return IN_PROGRESS;
  if (
    image.releaseIdentity !== release.build.releaseIdentity ||
    image.releaseIdentity !== previousBuild.releaseIdentity
  ) {
    return IMAGE_CHANGED;
  }
  if (!(await capability.readBackup(releaseBackupIdentity(release)))) return NO_BACKUP;
  return null;
}

function releaseBackupIdentity(release: ModuleBuild): BackupIdentity {
  return backupIdentity.parse({
    releaseId: release.releaseId,
    approvedBuildId: release.id,
    buildDigest: release.buildDigest,
    baseReleasedBuildId: release.baseReleasedBuildId,
    baseBuildDigest: release.baseBuildDigest,
  });
}

function pendingRevertRequest(
  requestedBy: string,
  evidence: string,
  requestedAt: Date,
): ReleaseRevert {
  return {
    requestedBy,
    requestedAt: requestedAt.toISOString(),
    evidence,
    refusal: null,
    revertedAt: null,
  };
}

function releaseNotFound() {
  return new ApplicationError("NOT_FOUND", "This release doesn't exist.");
}

function notAcknowledged() {
  return new ApplicationError(
    "INVALID_INPUT",
    "Confirm that the listed changes will be lost before undoing.",
  );
}
