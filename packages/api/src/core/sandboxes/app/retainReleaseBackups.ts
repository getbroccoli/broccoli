import type { Logger } from "@getbroccoli/sdk";
import type { Transact } from "@getbroccoli/sdk/db";

import { readReleaseBackupRows, readUpdateBackupRows } from "../db";
import {
  type BackupIdentity,
  type CompletedBackup,
  type CompletedUpdateBackup,
  type ReleaseBackupRow,
  releaseBackupRetention,
  type UpdateBackupIdentity,
  type UpdateBackupRow,
  updateBackupRetention,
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

type UpdateRetention = {
  rows: readonly UpdateBackupRow[];
  backup: {
    readUpdate(
      identity: UpdateBackupIdentity,
      signal: AbortSignal,
    ): Promise<CompletedUpdateBackup | null>;
    remove(backupId: string, signal: AbortSignal): Promise<void>;
  };
  signal: AbortSignal;
  requireWriter: () => Promise<void>;
  logger: Logger;
};

/** Keeps the newest release and update backups after a supervised start; never stops the start. */
export async function retainInstallationBackups({
  transact,
  backup,
  signal,
  requireWriter,
  logger,
  releaseId,
}: {
  transact: Transact;
  backup: () => Promise<
    | {
        read: Retention["backup"]["read"];
        readUpdate: UpdateRetention["backup"]["readUpdate"];
        remove: Retention["backup"]["remove"];
      }
    | undefined
  >;
  signal: AbortSignal;
  requireWriter: () => Promise<void>;
  logger: Logger;
  releaseId: string | undefined;
}): Promise<void> {
  try {
    signal.throwIfAborted();
    const files = await backup();
    if (!files) return;
    const rows = await transact(readReleaseBackupRows);
    const updateRows = await transact(readUpdateBackupRows);
    const retention = { backup: files, signal, requireWriter, logger };
    await retainReleaseBackups({ rows, ...retention });
    if (updateRows.length) await retainUpdateBackups({ rows: updateRows, ...retention });
  } catch {
    if (!signal.aborted) {
      logger.warn({ releaseId }, "Release backup retention could not finish");
    }
  }
}

/** Prunes only exact ledger-backed release backups, after confirming the replacements exist. */
export async function retainReleaseBackups({
  rows,
  backup,
  signal,
  requireWriter,
  logger,
}: Retention): Promise<void> {
  const plan = releaseBackupRetention(rows);
  if (!plan) return;
  await retainExpired({
    plan,
    read: (identity, readSignal) => backup.read(identity, readSignal),
    remove: (identity, removeSignal) => backup.remove(identity.releaseId, removeSignal),
    signal,
    requireWriter,
    logRemoved: (identity) =>
      logger.info(
        { releaseId: identity.releaseId, buildId: identity.approvedBuildId },
        "Expired release backup removed",
      ),
  });
}

/** Prunes update backups beyond the last three attempts, after confirming the kept ones exist. */
async function retainUpdateBackups({
  rows,
  backup,
  signal,
  requireWriter,
  logger,
}: UpdateRetention): Promise<void> {
  const plan = updateBackupRetention(rows);
  if (!plan) return;
  await retainExpired({
    plan,
    read: (identity, readSignal) => backup.readUpdate(identity, readSignal),
    remove: (identity, removeSignal) => backup.remove(identity.backupId, removeSignal),
    signal,
    requireWriter,
    logRemoved: (identity) =>
      logger.info(
        {
          backupId: identity.backupId,
          fromRelease: identity.fromRelease,
          toRelease: identity.toRelease,
        },
        "Expired update backup removed",
      ),
  });
}

async function retainExpired<I>({
  plan,
  read,
  remove,
  signal,
  requireWriter,
  logRemoved,
}: {
  plan: { keep: readonly I[]; expired: readonly I[] };
  read: (identity: I, signal: AbortSignal) => Promise<unknown>;
  remove: (identity: I, signal: AbortSignal) => Promise<void>;
  signal: AbortSignal;
  requireWriter: () => Promise<void>;
  logRemoved: (identity: I) => void;
}): Promise<void> {
  let replacementsVerified = false;
  for (const identity of plan.expired) {
    signal.throwIfAborted();
    if (!(await read(identity, signal))) continue;
    if (!replacementsVerified) {
      await requireWriter();
      for (const replacement of plan.keep) {
        if (!(await read(replacement, signal))) return;
      }
      replacementsVerified = true;
    }
    await requireWriter();
    signal.throwIfAborted();
    await remove(identity, signal);
    logRemoved(identity);
  }
}
