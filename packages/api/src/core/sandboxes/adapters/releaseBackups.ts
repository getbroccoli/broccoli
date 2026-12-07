import { createHash } from "node:crypto";
import {
  type FileHandle,
  link,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readdir,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

import {
  backupIdentity,
  completedBackup,
  sameBackupIdentity,
  type BackupIdentity,
  type CompletedBackup,
  type VerifiedReleaseBackup,
} from "../domain";
import {
  openPrivateBackupFile,
  privateBackupFolder,
  readBackupRecord,
  syncBackupFolder,
} from "./releaseBackupFiles";

export interface BackupTools {
  beforeDump?(): Promise<void>;
  dump(archive: FileHandle): Promise<void>;
  verify(archive: string): Promise<void>;
}

export interface ReleaseBackups {
  /** Existing validated publication for the same attempt, or one new immutable publication. */
  publish(identity: BackupIdentity): Promise<CompletedBackup>;
  /** Consumers may recover ancestry by release ID even after the database has been replaced. */
  read(attempt: string | BackupIdentity, signal?: AbortSignal): Promise<CompletedBackup | null>;
  reclaimStaging(): Promise<void>;
  /** Only the installation's writer calls this for an attempt cleared by release retention. */
  remove(releaseId: string, signal?: AbortSignal): Promise<void>;
}

/** Publishes a private archive then its completion record, under the installation's writer lock. */
export function createReleaseBackups(dataDir: string, tools: BackupTools): ReleaseBackups {
  const folder = join(dataDir, "backups");
  const path = (id: string, extension: "dump" | "json") => join(folder, `${id}.${extension}`);
  const backups: ReleaseBackups = {
    async publish(identity) {
      const { releaseId } = backupIdentity.parse(identity);
      await mkdir(folder, { mode: 0o700, recursive: true });
      if (!(await privateBackupFolder(folder))) throw new Error("Backup storage is not private");
      await syncBackupFolder(dataDir);
      await backups.reclaimStaging();
      const existing = await backups.read(identity);
      if (existing) {
        await syncBackupFolder(folder);
        return existing;
      }
      if (await exists(path(releaseId, "json")))
        throw new Error("Completed backup could not be verified");
      await tools.beforeDump?.();
      // An interrupted publication with no record is not a completed backup.
      await removeFile(path(releaseId, "dump"));
      const staging = await mkdtemp(join(folder, `.${releaseId}-`));
      try {
        const archive = join(staging, "archive");
        const record = join(staging, "record");
        await writeArchive(archive, tools);
        const completed = completedBackup.parse({
          ...identity,
          formatVersion: 1,
          ...(await archiveEvidence(archive)),
        });
        await writeFile(record, JSON.stringify(completed) + "\n", {
          mode: 0o600,
          flag: "wx",
          flush: true,
        });
        // A hard link publishes atomically without replacing a completed file.
        await link(archive, path(releaseId, "dump"));
        await syncBackupFolder(folder);
        await link(record, path(releaseId, "json"));
        await syncBackupFolder(folder);
        return completed;
      } finally {
        await rm(staging, { recursive: true });
      }
    },

    read(attempt, signal) {
      return withVerifiedReleaseBackup(dataDir, attempt, ({ record }) => record, signal).catch(
        () => null,
      );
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

    async remove(releaseId, signal) {
      const id = z.uuid().parse(releaseId);
      if (!(await privateBackupFolder(folder))) throw new Error("Backup storage is not private");
      // Recovery can reference archives outside the restored database's ledger.
      if (await exists(join(folder, "recovery.json"))) {
        throw new Error("Release backup has unresolved recovery references");
      }
      signal?.throwIfAborted();
      if (!(await removeFile(path(id, "json"))) && !(await exists(path(id, "dump")))) return;
      await syncBackupFolder(folder);
      signal?.throwIfAborted();
      if (await removeFile(path(id, "dump"))) await syncBackupFolder(folder);
    },
  };
  return backups;
}

/** Uses the same open archive whose bytes were verified against the original v1 record. */
export async function withVerifiedReleaseBackup<T>(
  dataDir: string,
  attempt: BackupIdentity | string,
  use: (backup: VerifiedReleaseBackup, archive: FileHandle) => T | Promise<T>,
  signal?: AbortSignal,
): Promise<T | null> {
  signal?.throwIfAborted();
  const verified = await openVerifiedReleaseBackup(join(dataDir, "backups"), attempt, signal);
  if (!verified) return null;
  const { archive, ...backup } = verified;
  try {
    return await use(backup, archive);
  } finally {
    await archive.close();
  }
}

async function openVerifiedReleaseBackup(
  folder: string,
  attempt: BackupIdentity | string,
  signal?: AbortSignal,
) {
  const id = z.uuid().safeParse(typeof attempt === "string" ? attempt : attempt.releaseId);
  if (!id.success) return null;
  let archive: FileHandle | undefined;
  try {
    if (!(await privateBackupFolder(folder))) return null;
    const backup = await readRecord(join(folder, `${id.data}.json`));
    if (
      backup.record.releaseId !== id.data ||
      (typeof attempt !== "string" && !sameBackupIdentity(backup.record, attempt))
    ) {
      return null;
    }
    archive = await openPrivateBackupFile(join(folder, `${id.data}.dump`));
    const evidence = await readArchiveEvidence(archive, signal);
    if (
      evidence.archiveBytes !== backup.record.archiveBytes ||
      evidence.archiveDigest !== backup.record.archiveDigest
    ) {
      await archive.close();
      return null;
    }
    return { ...backup, archive };
  } catch {
    await archive?.close();
    return null;
  }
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

async function readRecord(path: string) {
  const file = await openPrivateBackupFile(path);
  try {
    const bytes = await readBackupRecord(file);
    return {
      record: completedBackup.parse(JSON.parse(bytes.toString("utf8"))),
      recordDigest: `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
    };
  } finally {
    await file.close();
  }
}

async function archiveEvidence(path: string) {
  const file = await openPrivateBackupFile(path);
  try {
    return await readArchiveEvidence(file);
  } finally {
    await file.close();
  }
}

async function readArchiveEvidence(file: FileHandle, signal?: AbortSignal) {
  const hash = createHash("sha256");
  let archiveBytes = 0;
  for await (const chunk of file.createReadStream({
    autoClose: false,
    signal,
    start: 0,
  }) as AsyncIterable<Buffer>) {
    archiveBytes += chunk.length;
    hash.update(chunk);
  }
  return { archiveBytes, archiveDigest: `sha256:${hash.digest("hex")}` };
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
