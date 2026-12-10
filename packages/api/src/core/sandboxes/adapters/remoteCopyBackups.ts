import type { Logger } from "@getbroccoli/sdk";

import type { BackupIdentity } from "../domain";
import type { ReleaseBackups } from "./releaseBackups";
import type { ReleaseBackupMirror } from "./releaseBackupMirror";

/** The folder's backups with a stored copy behind them: published to it, read from it when missing. */
export function withRemoteCopy(
  backups: ReleaseBackups,
  { mirror, logger }: { mirror: ReleaseBackupMirror; logger: Logger },
  signal: AbortSignal,
): ReleaseBackups {
  const releaseOf = (attempt: string | BackupIdentity) =>
    typeof attempt === "string" ? attempt : attempt.releaseId;
  const hydrated = async <T>(attempt: string | BackupIdentity, read: () => Promise<T>) => {
    await mirror.hydrate(releaseOf(attempt), signal).catch(() => {
      logger.warn({ releaseId: releaseOf(attempt) }, "Release backup could not be fetched");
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
    async publishUndo(identity, revertRequestedAt) {
      const completed = await backups.publishUndo(identity, revertRequestedAt);
      await mirror.upload(identity.releaseId, "undo", signal);
      return completed;
    },
    read: (attempt, readSignal) => hydrated(attempt, () => backups.read(attempt, readSignal)),
    readUndo: (attempt, requestedAt, readSignal) =>
      hydrated(attempt, () => backups.readUndo(attempt, requestedAt, readSignal)),
    async remove(releaseId, removeSignal) {
      // Stored copies go first: if that fails, the folder's copy keeps the next start retrying.
      await mirror.remove(releaseId, removeSignal);
      await backups.remove(releaseId, removeSignal);
    },
  };
}
