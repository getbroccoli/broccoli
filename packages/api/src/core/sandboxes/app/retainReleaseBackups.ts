import type { Logger } from "@getbroccoli/sdk";

import {
  type BackupIdentity,
  type CompletedBackup,
  type ReleaseBackupRow,
  releaseBackupRetention,
} from "../domain";

type Retention = {
  rows: readonly ReleaseBackupRow[];
  backup: {
    read(identity: BackupIdentity, signal: AbortSignal): Promise<CompletedBackup | null>;
    remove(releaseId: string, signal: AbortSignal): Promise<void>;
  };
  signal: AbortSignal;
  requireWriter: () => Promise<void>;
  logger: Logger;
};

/** Prunes only exact ledger-backed backups, after confirming the three replacements exist. */
export async function retainReleaseBackups({
  rows,
  backup,
  signal,
  requireWriter,
  logger,
}: Retention): Promise<void> {
  const plan = releaseBackupRetention(rows);
  if (!plan) return;
  let replacementsVerified = false;
  for (const identity of plan.expired) {
    signal.throwIfAborted();
    if (!(await backup.read(identity, signal))) continue;
    if (!replacementsVerified) {
      await requireWriter();
      for (const replacement of plan.keep) {
        if (!(await backup.read(replacement, signal))) return;
      }
      replacementsVerified = true;
    }
    await requireWriter();
    signal.throwIfAborted();
    await backup.remove(identity.releaseId, signal);
    logger.info(
      { releaseId: identity.releaseId, buildId: identity.approvedBuildId },
      "Expired release backup removed",
    );
  }
}
