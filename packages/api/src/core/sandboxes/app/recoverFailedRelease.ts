import type { Logger } from "@getbroccoli/sdk";
import type { Transact } from "@getbroccoli/sdk/db";

import { type ModuleBuild, moduleBuildsRepository } from "../db";
import {
  backupIdentity,
  type BackupIdentity,
  failedMigration,
  type FailedMigration,
  RELEASE_FAILURES,
  type ReleaseFailure,
  type ReleaseRevert,
} from "../domain";
import { LiveBuildStartupError } from "./liveBuildStartup";

const RECOVERY_PROGRESS_MS = 60_000;

type RecoveryRefusal = "BACKUP_UNVERIFIED" | "RESTORE_FAILED" | "RESTORE_UNCONFIRMED";

/** Live stays down with its contents untouched; the next start tries again. */
export class ReleaseRecoveryRefused extends LiveBuildStartupError {
  constructor(readonly reason: RecoveryRefusal) {
    super(`Release recovery refused: ${reason}`);
  }
}

/** What the failed release row says before the restore, and what it records once put back. */
export interface FailedReleaseReconciliation {
  phase: "RELEASE_ACTIVATED" | "RELEASE_FAILED";
  activationOrder: bigint;
  failure: ReleaseFailure;
  failedMigration: FailedMigration | null;
}

/** What the released row says before its revert's restore, and the revert it records once put back. */
export interface RevertedReleaseReconciliation {
  phase: "RELEASED";
  activationOrder: bigint;
  revert: ReleaseRevert;
}

export type ReleaseReconciliation = FailedReleaseReconciliation | RevertedReleaseReconciliation;

export type RestoreOutcome = "RESTORED" | Exclude<RecoveryRefusal, "RESTORE_UNCONFIRMED">;

/** Exit codes and causes only, never tool output, so a refused recovery can be diagnosed. */
export interface RestoreDiagnosis {
  cause?: "NO_DIRECT_CONNECTION" | "EVENT_TRIGGER";
  pgRestoreExit?: number | null;
  psqlExit?: number | null;
  writerLost?: boolean;
  sqlState?: string | null;
}

export interface RestoreResult {
  outcome: RestoreOutcome;
  diagnosis?: RestoreDiagnosis;
}

type ReleaseRestore = (
  identity: BackupIdentity,
  reconciliation: FailedReleaseReconciliation,
) => Promise<RestoreResult>;

/** Puts live back from the backup of a release that failed after activation, before anything reads its build. */
export async function recoverFailedRelease({
  transact,
  restore,
  logger,
}: {
  transact: Transact;
  restore: ReleaseRestore;
  logger: Logger;
}): Promise<void> {
  const failed = await transact(async (tx) => {
    const builds = moduleBuildsRepository(tx);
    await builds.lockReleases();
    return builds.latestActivation();
  });
  if (!failed?.activationOrder || !isUnrecovered(failed)) return;
  const identifiers = { releaseId: failed.releaseId, buildId: failed.id };
  const refuse = (reason: RecoveryRefusal, diagnosis?: RestoreDiagnosis) => {
    logger.error({ ...diagnosis, ...identifiers, reason }, "Release recovery refused");
    return new ReleaseRecoveryRefused(reason);
  };
  const identity = backupIdentityOf(failed);
  if (!identity.success) throw refuse("BACKUP_UNVERIFIED");

  logger.info(identifiers, "Release recovery started");
  const started = performance.now();
  const elapsedMs = () => Math.round(performance.now() - started);
  const { outcome, diagnosis } = await whileLogging(
    restore(identity.data, {
      phase: failed.phase,
      activationOrder: failed.activationOrder,
      ...reconciliationOf(failed),
    }),
    () => logger.info({ ...identifiers, elapsedMs: elapsedMs() }, "Release recovery still running"),
  );
  const after = await transact((tx) => moduleBuildsRepository(tx).findStartupBuild(failed.id));
  if (after?.phase !== "RELEASE_FAILED" || after.activationOrder !== null) {
    throw refuse(outcome === "RESTORED" ? "RESTORE_UNCONFIRMED" : outcome, diagnosis);
  }
  if (outcome === "RESTORED") {
    logger.info(
      { ...identifiers, durationMs: elapsedMs() },
      "Release recovered; live runs its previous build",
    );
  } else {
    logger.info(identifiers, "Release already recovered");
  }
}

/** A large database takes long to restore; the operator sees it is still working. */
export function whileLogging<T>(work: Promise<T>, log: () => void): Promise<T> {
  const progress = setInterval(log, RECOVERY_PROGRESS_MS);
  return work.finally(() => clearInterval(progress));
}

function backupIdentityOf(build: Omit<ModuleBuild, "note">) {
  return backupIdentity.safeParse({
    releaseId: build.releaseId,
    approvedBuildId: build.id,
    buildDigest: build.buildDigest,
    baseReleasedBuildId: build.baseReleasedBuildId,
    baseBuildDigest: build.baseBuildDigest,
  });
}

function isUnrecovered(
  build: Omit<ModuleBuild, "note">,
): build is Omit<ModuleBuild, "note"> & { phase: "RELEASE_ACTIVATED" | "RELEASE_FAILED" } {
  return build.phase === "RELEASE_ACTIVATED" || build.phase === "RELEASE_FAILED";
}

/** An activation that never recorded its failure was interrupted, by a crash or a lost writer. */
function reconciliationOf(
  build: Omit<ModuleBuild, "note"> & { phase: "RELEASE_ACTIVATED" | "RELEASE_FAILED" },
) {
  if (build.phase === "RELEASE_ACTIVATED") {
    return { failure: "START_INTERRUPTED" as const, failedMigration: null };
  }
  const failure = RELEASE_FAILURES.find((known) => known === build.failure) ?? "START_FAILED";
  const migration = failedMigration.safeParse(build.failedMigration);
  return { failure, failedMigration: migration.success ? migration.data : null };
}
