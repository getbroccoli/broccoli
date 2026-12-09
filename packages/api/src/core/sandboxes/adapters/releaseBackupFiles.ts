import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { type FileHandle, lstat, open } from "node:fs/promises";
import { dirname } from "node:path";
import type { z } from "zod";

/** Bounds v1 backup records. */
export const MAX_BACKUP_RECORD_BYTES = 4096;

export interface ArchiveEvidence {
  archiveBytes: number;
  archiveDigest: string;
}

export async function readBackupRecord(file: FileHandle): Promise<Buffer> {
  const { size } = await file.stat();
  if (size > MAX_BACKUP_RECORD_BYTES) throw new Error("Backup record is too large");
  const buffer = Buffer.alloc(MAX_BACKUP_RECORD_BYTES + 1);
  const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
  if (bytesRead !== size) throw new Error("Backup record changed while reading");
  return buffer.subarray(0, bytesRead);
}

export async function openPrivateBackupFile(path: string): Promise<FileHandle> {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (stat.isFile() && stat.uid === process.getuid?.() && (stat.mode & 0o777) === 0o600) {
      return file;
    }
    throw new Error("Backup file is not private");
  } catch (error) {
    await file.close();
    throw error;
  }
}

export async function privateBackupFolder(path: string): Promise<boolean> {
  const stat = await lstat(path);
  return stat.isDirectory() && stat.uid === process.getuid?.() && (stat.mode & 0o777) === 0o700;
}

export async function syncBackupFolder(path: string): Promise<void> {
  const folder = await open(
    path,
    constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
  );
  try {
    await folder.sync();
  } finally {
    await folder.close();
  }
}

export async function readRecord<T>(
  path: string,
  schema: z.ZodType<T>,
): Promise<{ record: T; recordDigest: string }> {
  const file = await openPrivateBackupFile(path);
  try {
    const bytes = await readBackupRecord(file);
    return {
      record: schema.parse(JSON.parse(bytes.toString("utf8"))),
      recordDigest: `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
    };
  } finally {
    await file.close();
  }
}

export async function archiveEvidence(path: string): Promise<ArchiveEvidence> {
  const file = await openPrivateBackupFile(path);
  try {
    return await readArchiveEvidence(file);
  } finally {
    await file.close();
  }
}

export async function readArchiveEvidence(
  file: FileHandle,
  signal?: AbortSignal,
): Promise<ArchiveEvidence> {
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

/** Opens the record and the exact archive whose bytes and digest it confirms. */
export async function openVerifiedBackup<T extends ArchiveEvidence>(
  files: { dump: string; record: string },
  schema: z.ZodType<T>,
  accept: (record: T) => boolean,
  signal?: AbortSignal,
) {
  let archive: FileHandle | undefined;
  try {
    if (!(await privateBackupFolder(dirname(files.record)))) return null;
    const backup = await readRecord(files.record, schema);
    if (!accept(backup.record)) return null;
    archive = await openPrivateBackupFile(files.dump);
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
