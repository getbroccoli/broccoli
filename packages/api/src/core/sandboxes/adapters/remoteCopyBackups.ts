import type { Logger } from "@getbroccoli/sdk";

import { backupAttemptId, type BackupAttemptIdentity } from "../domain";
import type { ReleaseBackups } from "./releaseBackups";
import type { ReleaseBackupMirror } from "./releaseBackupMirror";

/** The folder's backups with a stored copy behind them: published to it, read from it when missing. */
export function withRemoteCopy(
  backups: ReleaseBackups,
  { mirror, logger }: { mirror: ReleaseBackupMirror; logger: Logger },
  signal: AbortSignal,
): ReleaseBackups {
  const hydrated = async <T>(attempt: string | BackupAttemptIdentity, read: () => Promise<T>) => {
    const id = typeof attempt === "string" ? attempt : backupAttemptId(attempt);
    await mirror.hydrate(id, signal).catch(() => {
      logger.warn({ backupId: id }, "Backup could not be fetched");
    });
    return read();
  };
  return {
    ...backups,
    async publish(identity) {
      const completed = await backups.publish(identity);
      await mirror.upload(identity.releaseId, "release", signal);
      return completed;
    },
    async publishUpdate(identity) {
      const completed = await backups.publishUpdate(identity);
      await mirror.upload(identity.backupId, "update", signal);
      return completed;
    },
    async publishUndo(identity, revertRequestedAt) {
      const completed = await backups.publishUndo(identity, revertRequestedAt);
      await mirror.upload(identity.releaseId, "undo", signal);
      return completed;
    },
    read: (attempt, readSignal) => hydrated(attempt, () => backups.read(attempt, readSignal)),
    readUpdate: (attempt, readSignal) =>
      hydrated(attempt, () => backups.readUpdate(attempt, readSignal)),
    readUndo: (attempt, requestedAt, readSignal) =>
      hydrated(attempt, () => backups.readUndo(attempt, requestedAt, readSignal)),
    async remove(attemptId, removeSignal) {
      // Stored copies go first: if that fails, the folder's copy keeps the next start retrying.
      await mirror.remove(attemptId, removeSignal);
      await backups.remove(attemptId, removeSignal);
    },
  };
}
