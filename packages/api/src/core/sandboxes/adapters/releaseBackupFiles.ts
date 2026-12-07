import { constants } from "node:fs";
import { type FileHandle, lstat, open } from "node:fs/promises";

/** Bounds both v1 backup records and recovery intents. */
export const MAX_BACKUP_RECORD_BYTES = 4096;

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
