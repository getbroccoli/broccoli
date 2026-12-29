import { mkdir, mkdtemp, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";

import { decryptBackupFile, encryptBackupFile } from "./backupEncryption";
import type { ObjectStorage } from "./s3ObjectStorage";

/** The two backups of one attempt: the one taken before it, and the copy of live saved before a revert. */
const SETS = ["", "undo-"] as const;
const PREFIX = { release: "", update: "", undo: "undo-" } as const;

export interface ReleaseBackupMirror {
  /**
   * Stores one local backup of a release, dump before record. The backup taken before a release
   * never changes once stored; the copy of live is saved again by each revert request, so it replaces the stored one.
   */
  upload(attemptId: string, backup: keyof typeof PREFIX, signal?: AbortSignal): Promise<void>;
  /** Puts back the stored backups the local folder lacks; nothing stored is left half-written. */
  hydrate(attemptId: string, signal?: AbortSignal): Promise<void>;
  remove(attemptId: string, signal?: AbortSignal): Promise<void>;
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
    async upload(attemptId, backup, signal) {
      const dump = `${PREFIX[backup]}${attemptId}.dump`;
      const record = `${PREFIX[backup]}${attemptId}.json`;
      if (!(await exists(join(folder, record)))) return;
      if (backup !== "undo" && (await storage.has(record, signal))) return;
      // A replaced copy loses its record first, so its new dump never pairs with the old record.
      if (backup === "undo") await storage.delete(record, signal);
      const staging = await mkdtemp(join(folder, `.${attemptId}-`));
      try {
        for (const name of [dump, record]) {
          const sealed = join(staging, name);
          await encryptBackupFile(key, name, join(folder, name), sealed);
          await storage.put(name, sealed, signal);
        }
      } finally {
        await rm(staging, { recursive: true });
      }
    },

    async hydrate(attemptId, signal) {
      // A replaced pod starts without the folder.
      await mkdir(folder, { mode: 0o700, recursive: true });
      for (const set of SETS) {
        const dump = `${set}${attemptId}.dump`;
        const record = `${set}${attemptId}.json`;
        if (await exists(join(folder, record))) continue;
        const staging = await mkdtemp(join(folder, `.${attemptId}-`));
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

    async remove(attemptId, signal) {
      for (const set of SETS) {
        // The record goes first, so a half-removed backup never looks complete.
        await storage.delete(`${set}${attemptId}.json`, signal);
        await storage.delete(`${set}${attemptId}.dump`, signal);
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
