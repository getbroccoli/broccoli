import { join } from "node:path";

import type { Logger } from "@getbroccoli/sdk";

import { backupKeyFrom } from "./backupEncryption";
import { createReleaseBackupMirror } from "./releaseBackupMirror";
import { createS3ObjectStorage, type S3Location } from "./s3ObjectStorage";

/** A managed instance keeps its backups under its own prefix, sealed with a key of its own secret. */
export function managedRemoteBackups({
  config,
  instanceId,
  dataDir,
  encryptionKey,
  logger,
}: {
  config: S3Location;
  instanceId: string;
  dataDir: string;
  encryptionKey: string;
  logger: Logger;
}) {
  const storage = createS3ObjectStorage(config, `${instanceId}/backups/`);
  const mirror = createReleaseBackupMirror({
    folder: join(dataDir, "backups"),
    storage,
    key: backupKeyFrom(encryptionKey),
  });
  return { storage, mirror, logger };
}
