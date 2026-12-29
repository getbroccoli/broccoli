import type { Logger } from "@getbroccoli/sdk";
import type { Transact } from "@getbroccoli/sdk/db";

import { createRecordHistoryService } from "../../records";
import {
  confirmedReleaseTime,
  type JobAdmissionRelease,
  moduleBuildsRepository,
  refusePendingRelease,
  type ReleaseActivationSelection,
  type StartupReleaseRefusal,
} from "../db";
import {
  backupIdentity,
  type BackupIdentity,
  type CompletedBackup,
  type CompletedUndo,
  type SandboxBuild,
} from "../domain";
import { effectiveLiveBuildOf, type LiveImage } from "./buildBaseline";
import { releaseTargetRefusal } from "./buildReleaseReadback";
import { stopOnRefusedBuild } from "./liveBuildStartup";
import {
  recoverFailedRelease,
  type ReleaseReconciliation,
  type RestoreResult,
} from "./recoverFailedRelease";
import { revertPendingRelease } from "./revertRelease";

type SupervisedBuild = { build: SandboxBuild; release?: JobAdmissionRelease };

const recordHistory = createRecordHistoryService();

type SupervisedBuildDependencies = {
  transact: Transact;
  image: LiveImage & { releaseIdentity: string };
  backup: {
    refusal(options?: {
      checkSpace: boolean;
    }): Promise<{ reason: "BACKUP_SPACE" | "RELEASE_UNAVAILABLE" } | null>;
    publish(identity: BackupIdentity): Promise<CompletedBackup>;
    publishUndo(identity: BackupIdentity, revertRequestedAt: string): Promise<CompletedUndo>;
    restore(
      identity: BackupIdentity,
      reconciliation: ReleaseReconciliation,
    ): Promise<RestoreResult>;
  };
  /** Runs after module recovery and reverts, before a pending module release activates. */
  afterRecovery?: () => Promise<void>;
  lost: AbortSignal;
  logger: Logger;
  activate: (
    selection: ReleaseActivationSelection,
    backup: CompletedBackup,
  ) => Promise<JobAdmissionRelease>;
};

/**
 * Puts back a release that failed after activation, then consumes a pending request, before
 * modules or jobs start on a supervised replacement.
 */
export async function prepareSupervisedBuild({
  transact,
  image,
  backup,
  afterRecovery,
  lost,
  logger,
  activate,
}: SupervisedBuildDependencies): Promise<SupervisedBuild> {
  await recoverFailedRelease({ transact, restore: backup.restore.bind(backup), logger });
  await revertPendingRelease({ transact, image, backup, lost, logger });
  await afterRecovery?.();
  const { live, pending, previous, historyCutoff } = await readPendingRelease(
    transact,
    image,
  ).catch((error) => {
    stopOnRefusedBuild(error, logger);
    throw error;
  });
  if (!pending) return { build: live.build };
  if (pending.phase !== "RELEASE_REQUESTED") {
    throw new Error("The pending release needs recovery before startup");
  }
  const request = backupIdentity.parse({
    releaseId: pending.releaseId,
    approvedBuildId: pending.id,
    buildDigest: pending.buildDigest,
    baseReleasedBuildId: pending.baseReleasedBuildId,
    baseBuildDigest: pending.baseBuildDigest,
  });
  const identifiers = { releaseId: request.releaseId, buildId: request.approvedBuildId };
  const refuse = async (reason: StartupReleaseRefusal) => {
    await recordRefusal(transact, request, reason);
    logger.warn({ ...identifiers, reason }, "Live release refused");
    return { build: live.build };
  };
  if (releaseTargetRefusal(pending, live)) return refuse("LIVE_BUILD_CHANGED");

  // The publisher checks space when it needs a new dump.
  const refusal = await backup.refusal({ checkSpace: false });
  if (refusal) return refuse(refusal.reason);
  let published: CompletedBackup;
  try {
    published = await backup.publish(request);
  } catch {
    lost.throwIfAborted();
    return refuse((await backup.refusal())?.reason ?? "BACKUP_FAILED");
  }
  const release = await activate({ request, previous, image, historyCutoff }, published);
  logger.info(identifiers, "Backed up live and activated build");
  return { build: { ...image, packages: pending.build.packages }, release };
}

function readPendingRelease(transact: Transact, image: LiveImage) {
  return transact(async (tx) => {
    const builds = moduleBuildsRepository(tx);
    await builds.lockReleases();
    const live = await effectiveLiveBuildOf(tx, image);
    const pending = await builds.pendingRelease();
    const historyCutoff = await recordHistory.readWatermark(tx);
    const confirmed = live.confirmed;
    const previous =
      pending && confirmed
        ? {
            releaseId: confirmed.releaseId!,
            approvedBuildId: confirmed.id,
            buildDigest: confirmed.buildDigest,
            activationOrder: confirmed.activationOrder!,
            releasedAtUtc: await confirmedReleaseTime(tx, confirmed.id),
          }
        : null;
    return { live, pending, previous, historyCutoff };
  });
}

async function recordRefusal(
  transact: Transact,
  request: BackupIdentity,
  reason: StartupReleaseRefusal,
) {
  await transact(async (tx) => {
    await moduleBuildsRepository(tx).lockReleases();
    await refusePendingRelease(tx, request, reason);
  });
}
