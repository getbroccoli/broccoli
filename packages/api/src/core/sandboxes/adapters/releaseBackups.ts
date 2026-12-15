import type { FileHandle } from "node:fs/promises";
import {
  lstat,
  link,
  mkdir,
  mkdtemp,
  open,
  readdir,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";

import {
  backupIdentity,
  completedBackup,
  completedUndo,
  completedUpdateBackup,
  sameBackupIdentity,
  sameUpdateBackupIdentity,
  updateBackupIdentity,
  type BackupIdentity,
  type CompletedBackup,
  type CompletedUndo,
  type CompletedUpdateBackup,
  type UpdateBackupIdentity,
} from "../domain";
import {
  archiveEvidence,
  openVerifiedBackup,
  privateBackupFolder,
  readRecord,
  syncBackupFolder,
  type ArchiveEvidence,
} from "./releaseBackupFiles";

export interface BackupTools {
  beforeDump?(): Promise<void>;
  dump(archive: FileHandle): Promise<void>;
  verify(archive: string): Promise<void>;
}

export interface ReleaseBackups {
  /** Existing validated publication for the same attempt, or one new immutable publication. */
  publish(identity: BackupIdentity): Promise<CompletedBackup>;
  /** Existing backup of the same Broccoli update attempt, or one new immutable publication. */
  publishUpdate(identity: UpdateBackupIdentity): Promise<CompletedUpdateBackup>;
  /** The current live database saved before this revert replaces it, or an existing verified one. */
  publishUndo(identity: BackupIdentity, revertRequestedAt: string): Promise<CompletedUndo>;
  /** Consumers may recover ancestry by attempt ID even after the database has been replaced. */
  read(attempt: string | BackupIdentity, signal?: AbortSignal): Promise<CompletedBackup | null>;
  readUpdate(
    attempt: string | UpdateBackupIdentity,
    signal?: AbortSignal,
  ): Promise<CompletedUpdateBackup | null>;
  readUndo(
    attempt: BackupIdentity,
    revertRequestedAt: string,
    signal?: AbortSignal,
  ): Promise<CompletedUndo | null>;
  reclaimStaging(): Promise<void>;
  /** Only the installation's writer calls this for an attempt cleared by retention. */
  remove(attemptId: string, signal?: AbortSignal): Promise<void>;
}

/** Publishes private archives then their completion records, under the installation's writer lock. */
export function createReleaseBackups(dataDir: string, tools: BackupTools): ReleaseBackups {
  const folder = join(dataDir, "backups");
  const backups: ReleaseBackups = {
    publish(identity) {
      const parsed = backupIdentity.parse(identity);
      return publishImmutable(
        parsed.releaseId,
        backupFiles(folder, parsed.releaseId),
        () => backups.read(parsed),
        (evidence) => completedBackup.parse({ ...parsed, formatVersion: 1, ...evidence }),
      );
    },

    publishUpdate(identity) {
      const parsed = updateBackupIdentity.parse(identity);
      return publishImmutable(
        parsed.backupId,
        backupFiles(folder, parsed.backupId),
        () => backups.readUpdate(parsed),
        (evidence) => completedUpdateBackup.parse({ ...parsed, formatVersion: 1, ...evidence }),
      );
    },

    async publishUndo(identity, revertRequestedAt) {
      const { releaseId } = backupIdentity.parse(identity);
      const requestedAt = z.iso.datetime().parse(revertRequestedAt);
      await prepareStorage();
      const existing = await backups.readUndo(identity, requestedAt);
      if (existing) {
        await syncBackupFolder(folder);
        return existing;
      }
      const files = undoFiles(folder, releaseId);
      // An unreadable record is not replaced behind the owner's back.
      if (await exists(files.record)) await readRecord(files.record, completedUndo);
      await tools.beforeDump?.();
      await removeFile(files.dump);
      await removeFile(files.record);
      return stageAndPublish(folder, releaseId, tools, files, (evidence) =>
        completedUndo.parse({
          ...identity,
          formatVersion: 1,
          ...evidence,
          revertRequestedAt: requestedAt,
        }),
      );
    },

    read(attempt, signal) {
      const id = typeof attempt === "string" ? attempt : attempt.releaseId;
      return readVerified(
        id,
        completedBackup,
        (record) =>
          record.releaseId === id &&
          (typeof attempt === "string" || sameBackupIdentity(record, attempt)),
        signal,
      );
    },

    readUpdate(attempt, signal) {
      const id = typeof attempt === "string" ? attempt : attempt.backupId;
      return readVerified(
        id,
        completedUpdateBackup,
        (record) =>
          record.backupId === id &&
          (typeof attempt === "string" || sameUpdateBackupIdentity(record, attempt)),
        signal,
      );
    },

    async readUndo(attempt, revertRequestedAt, signal) {
      const requestedAt = z.iso.datetime().safeParse(revertRequestedAt);
      if (!requestedAt.success) return null;
      const verified = await openUndo(dataDir, attempt, requestedAt.data, signal).catch(() => null);
      if (!verified) return null;
      await verified.archive.close();
      return verified.record;
    },

    async reclaimStaging() {
      if (!(await exists(folder))) return;
      if (!(await privateBackupFolder(folder))) throw new Error("Backup storage is not private");
      for (const name of await readdir(folder)) {
        const match = /^\.(.+)-[a-zA-Z0-9]{6}$/.exec(name);
        if (!match || !z.uuid().safeParse(match[1]).success) continue;
        const staging = join(folder, name);
        if (await privateBackupFolder(staging)) await rm(staging, { recursive: true });
      }
    },

    async remove(attemptId, signal) {
      const id = z.uuid().parse(attemptId);
      if (!(await privateBackupFolder(folder))) throw new Error("Backup storage is not private");
      await removeStoredBackup(backupFiles(folder, id), signal);
      await removeStoredBackup(undoFiles(folder, id), signal);
    },
  };
  return backups;

  async function publishImmutable<T>(
    attemptId: string,
    files: { dump: string; record: string },
    readExisting: () => Promise<T | null>,
    complete: (evidence: ArchiveEvidence) => T,
  ): Promise<T> {
    await prepareStorage();
    const existing = await readExisting();
    if (existing) {
      await syncBackupFolder(folder);
      return existing;
    }
    if (await exists(files.record)) throw new Error("Completed backup could not be verified");
    await tools.beforeDump?.();
    // An interrupted publication with no record is not a completed backup.
    await removeFile(files.dump);
    return stageAndPublish(folder, attemptId, tools, files, complete);
  }

  async function readVerified<T extends ArchiveEvidence>(
    id: string,
    schema: z.ZodType<T>,
    accept: (record: T) => boolean,
    signal?: AbortSignal,
  ): Promise<T | null> {
    return withVerifiedBackup(dataDir, id, schema, accept, ({ record }) => record, signal).catch(
      () => null,
    );
  }

  async function prepareStorage() {
    await mkdir(folder, { mode: 0o700, recursive: true });
    if (!(await privateBackupFolder(folder))) throw new Error("Backup storage is not private");
    await syncBackupFolder(dataDir);
    await backups.reclaimStaging();
  }
}

/** Opens the verified archive of one attempt and hands it to `use` before closing it. */
export async function withVerifiedBackup<T extends ArchiveEvidence, R = T>(
  dataDir: string,
  attemptId: string,
  schema: z.ZodType<T>,
  accept: (record: T) => boolean,
  use: (backup: { record: T; recordDigest: string }, archive: FileHandle) => R | Promise<R>,
  signal?: AbortSignal,
): Promise<R | null> {
  signal?.throwIfAborted();
  const id = z.uuid().safeParse(attemptId);
  if (!id.success) return null;
  const verified = await openVerifiedBackup(
    backupFiles(join(dataDir, "backups"), id.data),
    schema,
    accept,
    signal,
  );
  if (!verified) return null;
  const { archive, ...backup } = verified;
  try {
    return await use(backup, archive);
  } finally {
    await archive.close();
  }
}

async function openUndo(
  dataDir: string,
  attempt: BackupIdentity,
  revertRequestedAt: string,
  signal?: AbortSignal,
) {
  const id = z.uuid().safeParse(attempt.releaseId);
  if (!id.success) return null;
  return openVerifiedBackup(
    undoFiles(join(dataDir, "backups"), id.data),
    completedUndo,
    (record) =>
      record.revertRequestedAt === revertRequestedAt && sameBackupIdentity(record, attempt),
    signal,
  );
}

function backupFiles(folder: string, id: string) {
  return { dump: join(folder, `${id}.dump`), record: join(folder, `${id}.json`) };
}

function undoFiles(folder: string, id: string) {
  return { dump: join(folder, `undo-${id}.dump`), record: join(folder, `undo-${id}.json`) };
}

async function stageAndPublish<T>(
  folder: string,
  attemptId: string,
  tools: BackupTools,
  files: { dump: string; record: string },
  complete: (evidence: ArchiveEvidence) => T,
): Promise<T> {
  const staging = await mkdtemp(join(folder, `.${attemptId}-`));
  try {
    const archive = join(staging, "archive");
    const record = join(staging, "record");
    await writeArchive(archive, tools);
    const completed = complete(await archiveEvidence(archive));
    await writeFile(record, JSON.stringify(completed) + "\n", {
      mode: 0o600,
      flag: "wx",
      flush: true,
    });
    // A hard link publishes atomically without replacing a completed file.
    await link(archive, files.dump);
    await syncBackupFolder(folder);
    await link(record, files.record);
    await syncBackupFolder(folder);
    return completed;
  } finally {
    await rm(staging, { recursive: true });
  }
}

async function removeStoredBackup(files: { dump: string; record: string }, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (!(await removeFile(files.record)) && !(await exists(files.dump))) return;
  await syncBackupFolder(dirname(files.record));
  signal?.throwIfAborted();
  if (await removeFile(files.dump)) await syncBackupFolder(dirname(files.record));
}

async function writeArchive(path: string, tools: BackupTools) {
  const file = await open(path, "wx", 0o600);
  try {
    await tools.dump(file);
    await file.sync();
  } finally {
    await file.close();
  }
  await tools.verify(path);
}

async function exists(path: string) {
  return lstat(path).then(
    () => true,
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return false;
      throw error;
    },
  );
}

async function removeFile(path: string) {
  return unlink(path).then(
    () => true,
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return false;
      throw error;
    },
  );
}
