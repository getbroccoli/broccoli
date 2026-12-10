import { mkdtemp, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";

import { decryptBackupFile, encryptBackupFile } from "./backupEncryption";
import type { ObjectStorage } from "./s3ObjectStorage";

/** The two backups of one release: the one taken before it, and the copy of live saved before a revert. */
const SETS = ["", "undo-"] as const;

export interface ReleaseBackupMirror {
  /** Stores the local backups of a release, each dump before its record. */
  upload(releaseId: string, signal?: AbortSignal): Promise<void>;
  /** Puts back the stored backups the local folder lacks; nothing stored is left half-written. */
  hydrate(releaseId: string, signal?: AbortSignal): Promise<void>;
  remove(releaseId: string, signal?: AbortSignal): Promise<void>;
}

/** Keeps encrypted copies of the folder's backups on object storage; the folder itself is scratch. */
export function createReleaseBackupMirror({
  folder,
  storage,
  key,
}: {
  folder: string;
  storage: ObjectStorage;
  key: Buffer;
}): ReleaseBackupMirror {
  return {
    async upload(releaseId, signal) {
      for (const set of SETS) {
        const dump = `${set}${releaseId}.dump`;
        const record = `${set}${releaseId}.json`;
        if (!(await exists(join(folder, record))) || (await storage.has(record, signal))) continue;
        const staging = await mkdtemp(join(folder, `.${releaseId}-`));
        try {
          for (const name of [dump, record]) {
            const sealed = join(staging, name);
            await encryptBackupFile(key, name, join(folder, name), sealed);
            await storage.put(name, sealed, signal);
          }
        } finally {
          await rm(staging, { recursive: true });
        }
      }
    },

    async hydrate(releaseId, signal) {
      for (const set of SETS) {
        const dump = `${set}${releaseId}.dump`;
        const record = `${set}${releaseId}.json`;
        if (await exists(join(folder, record))) continue;
        const staging = await mkdtemp(join(folder, `.${releaseId}-`));
        try {
          const sealed = join(staging, "sealed");
          // The record is the commit point: without it there is nothing to bring back.
          if (!(await storage.get(record, sealed, signal))) continue;
          await decryptBackupFile(key, record, sealed, join(staging, record));
          await rm(sealed);
          if (!(await storage.get(dump, sealed, signal)))
            throw new Error("Stored backup has no dump");
          await decryptBackupFile(key, dump, sealed, join(staging, dump));
          await rename(join(staging, dump), join(folder, dump));
          await rename(join(staging, record), join(folder, record));
        } finally {
          await rm(staging, { recursive: true });
        }
      }
    },

    async remove(releaseId, signal) {
      for (const set of SETS) {
        // The record goes first, so a half-removed backup never looks complete.
        await storage.delete(`${set}${releaseId}.json`, signal);
        await storage.delete(`${set}${releaseId}.dump`, signal);
      }
    },
  };
}

async function exists(path: string) {
  return stat(path).then(
    () => true,
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return false;
      throw error;
    },
  );
}
