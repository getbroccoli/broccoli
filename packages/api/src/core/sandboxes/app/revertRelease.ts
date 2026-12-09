import type { Logger } from "@broccoli/sdk";
import { ormOf, type Transact, type Tx } from "@broccoli/sdk/db";
import { sql } from "drizzle-orm";
import { z } from "zod";

import { createInstanceService } from "../../instance";
import { createRecordHistoryService } from "../../records";
import { type ModuleBuild, moduleBuildsRepository } from "../db";
import {
  backupIdentity,
  type BackupIdentity,
  type CompletedUndo,
  releaseRevert,
  type ReleaseRevert,
  type ReleaseRevertRefusal,
  type SandboxBuild,
} from "../domain";
import type { LiveImage } from "./buildBaseline";
import {
  ReleaseRecoveryRefused,
  type ReleaseReconciliation,
  type RestoreDiagnosis,
  type RestoreResult,
} from "./recoverFailedRelease";

type RevertBackup = {
  refusal(): Promise<{ reason: "BACKUP_SPACE" | "RELEASE_UNAVAILABLE" } | null>;
  publishUndo(identity: BackupIdentity, revertRequestedAt: string): Promise<CompletedUndo>;
  restore(identity: BackupIdentity, reconciliation: ReleaseReconciliation): Promise<RestoreResult>;
};

type PendingRevert = {
  release: ModuleBuild;
  revert: ReleaseRevert;
  refusal: ReleaseRevertRefusal | null;
  activationOrder: bigint;
};

const recordHistory = createRecordHistoryService();
const instances = createInstanceService();
const revertsTable = z.strictObject({
  endedRuns: z.number().int().nonnegative(),
  hasJobs: z.boolean(),
});
const cancelledJobsTable = z.strictObject({
  cancelledJobs: z.number().int().nonnegative(),
});

/**
 * Puts live back from the backup of a release whose owner confirmed a revert, keeping the discarded
 * state as an undo backup, before modules or jobs start on a supervised replacement.
 */
export async function revertPendingRelease({
  transact,
  image,
  backup,
  lost,
  logger,
}: {
  transact: Transact;
  image: LiveImage & { releaseIdentity: string };
  backup: RevertBackup;
  lost: AbortSignal;
  logger: Logger;
}): Promise<void> {
  const pending = await readPendingRevert(transact, image);
  if (!pending) return;
  const identity = backupIdentity.parse({
    releaseId: pending.release.releaseId,
    approvedBuildId: pending.release.id,
    buildDigest: pending.release.buildDigest,
    baseReleasedBuildId: pending.release.baseReleasedBuildId,
    baseBuildDigest: pending.release.baseBuildDigest,
  });
  const identifiers = { releaseId: identity.releaseId, buildId: identity.approvedBuildId };
  if (pending.refusal) {
    await refuseRevert(transact, pending, pending.refusal, identifiers, logger);
    return;
  }
  if (!(await publishUndo({ backup, lost, transact, pending, identity, identifiers, logger }))) {
    return;
  }

  const startedAt = performance.now();
  logger.info(identifiers, "Release revert restore started");
  const { outcome, diagnosis } = await backup.restore(identity, {
    phase: "RELEASED",
    activationOrder: pending.activationOrder,
    revert: { ...pending.revert, revertedAt: new Date().toISOString() },
  });
  if (outcome !== "RESTORED") {
    await failRevert(transact, pending, outcome, diagnosis, identifiers, logger);
    return;
  }
  await confirmRevert(transact, pending, { identifiers, logger, startedAt, diagnosis });
}

function readPendingRevert(transact: Transact, image: LiveImage) {
  return transact(async (tx): Promise<PendingRevert | null> => {
    const builds = moduleBuildsRepository(tx);
    await builds.lockReleases();
    const release = await builds.latestActivation();
    if (!release || release.phase !== "RELEASED" || !isPendingRevert(release)) return null;
    if (release.activationOrder === null) throw new Error("Live release has no activation order");
    const revert = releaseRevert.parse(release.revert);
    const previous = release.baseReleasedBuildId
      ? await builds.findApproval(release.baseReleasedBuildId)
      : null;
    if (release.baseReleasedBuildId && !previous) throw new Error("Release base build is missing");
    const refusal = revertRefusal(
      release,
      previous?.build ?? { ...image, packages: [] },
      image,
      revert,
      (await instances.readInstance(tx)).ownerUserId,
      await recordHistory.readWatermark(tx),
    );
    return { release, revert, refusal, activationOrder: release.activationOrder };
  });
}

async function publishUndo({
  backup,
  lost,
  transact,
  pending,
  identity,
  identifiers,
  logger,
}: {
  backup: RevertBackup;
  lost: AbortSignal;
  transact: Transact;
  pending: PendingRevert;
  identity: BackupIdentity;
  identifiers: { releaseId: string; buildId: string };
  logger: Logger;
}): Promise<boolean> {
  try {
    const undo = await backup.publishUndo(identity, pending.revert.requestedAt);
    logger.info({ ...identifiers, archiveBytes: undo.archiveBytes }, "Undo backup published");
    return true;
  } catch {
    lost.throwIfAborted();
    const reason =
      (await backup.refusal())?.reason === "BACKUP_SPACE"
        ? "UNDO_BACKUP_SPACE"
        : "UNDO_BACKUP_FAILED";
    await refuseRevert(transact, pending, reason, identifiers, logger);
    return false;
  }
}

async function refuseRevert(
  transact: Transact,
  pending: PendingRevert,
  reason: ReleaseRevertRefusal,
  identifiers: { releaseId: string; buildId: string },
  logger: Logger,
) {
  await transact(async (tx) => {
    const builds = moduleBuildsRepository(tx);
    await builds.lockReleases();
    const refused = await builds.refuseRevert(pending.release.id, {
      ...pending.revert,
      refusal: reason,
    });
    if (!refused) throw new Error("Release revert request changed");
  });
  logger.warn({ ...identifiers, reason }, "Release revert refused");
}

async function failRevert(
  transact: Transact,
  pending: PendingRevert,
  outcome: RestoreResult["outcome"],
  diagnosis: RestoreDiagnosis | undefined,
  identifiers: { releaseId: string; buildId: string },
  logger: Logger,
) {
  if (diagnosis?.writerLost) {
    logger.error({ ...diagnosis, ...identifiers }, "Release revert restore failed");
    throw new ReleaseRecoveryRefused("RESTORE_FAILED");
  }
  const reason = outcome === "BACKUP_UNVERIFIED" ? "PREVIOUS_BACKUP_UNAVAILABLE" : "RESTORE_FAILED";
  await refuseRevert(transact, pending, reason, identifiers, logger);
  logger.error({ ...diagnosis, ...identifiers }, "Release revert restore failed");
}

async function confirmRevert(
  transact: Transact,
  pending: PendingRevert,
  {
    identifiers,
    logger,
    startedAt,
    diagnosis,
  }: {
    identifiers: { releaseId: string; buildId: string };
    logger: Logger;
    startedAt: number;
    diagnosis: RestoreDiagnosis | undefined;
  },
) {
  const { release, counts } = await transact(async (tx) => {
    const builds = moduleBuildsRepository(tx);
    await builds.lockReleases();
    return {
      release: await builds.findApproval(pending.release.id),
      counts: await readRevertCounts(tx, pending.revert.requestedAt),
    };
  });
  if (release?.phase !== "RELEASE_REVERTED" || release.activationOrder !== null) {
    logger.error(
      { ...diagnosis, ...identifiers, reason: "RESTORE_UNCONFIRMED" },
      "Release revert restore failed",
    );
    throw new ReleaseRecoveryRefused("RESTORE_UNCONFIRMED");
  }
  logger.info(
    { ...identifiers, durationMs: Math.round(performance.now() - startedAt), ...counts },
    "Release reverted",
  );
}

async function readRevertCounts(tx: Tx, requestedAt: string) {
  const { rows } = await ormOf(tx).execute(sql`
    select
      (select count(*)::int from public.sandbox_runs
        where end_reason = 'LIVE_REVERTED'
          and ended_at >= ${requestedAt}::timestamptz) as "endedRuns",
      pg_catalog.to_regclass('pgboss.job') is not null as "hasJobs"`);
  const counts = revertsTable.parse(rows[0]);
  if (!counts.hasJobs) return { endedRuns: counts.endedRuns, cancelledJobs: 0 };
  const { rows: jobs } = await ormOf(tx).execute(sql`
    select count(*)::int as "cancelledJobs" from pgboss.job
    where state = 'cancelled' and completed_on >= ${requestedAt}::timestamptz`);
  return { endedRuns: counts.endedRuns, ...cancelledJobsTable.parse(jobs[0]) };
}

function revertRefusal(
  release: ModuleBuild,
  previous: SandboxBuild,
  image: LiveImage,
  revert: ReleaseRevert,
  ownerUserId: string | null,
  watermark: bigint,
): ReleaseRevertRefusal | null {
  if (revert.requestedBy !== ownerUserId) return "REQUESTER_NO_LONGER_OWNER";
  if (BigInt(revert.evidence) !== watermark) return "CHANGED_AFTER_CONFIRMATION";
  if (
    image.releaseIdentity !== release.build.releaseIdentity ||
    image.releaseIdentity !== previous.releaseIdentity
  ) {
    return "IMAGE_CHANGED";
  }
  return null;
}

function isPendingRevert({ revert }: ModuleBuild) {
  return revert !== null && revert.refusal === null && revert.revertedAt === null;
}
