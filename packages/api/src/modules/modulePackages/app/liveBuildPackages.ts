import type { Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";

import { createFileStorageService } from "../../../core/files";
import { LiveBuildStartupError, readStartupLiveBuild } from "../../../core/sandboxes";
import { modulePackageRepository } from "../db";
import { ModulePackageRefused } from "../domain";
import { createModulePackageLoader, type LoadedModulePackages } from "./modulePackageLoader";

/** Loads exactly the confirmed live selection through the existing verified archive loader. */
export async function loadLiveBuildPackages({
  orm,
  dataDir,
  logger,
  release,
  releaseIdentity,
}: StoredBuildFiles & {
  release: string;
  releaseIdentity?: string;
}): Promise<LoadedModulePackages> {
  const { packages } = await readStartupLiveBuild({ orm, logger, release, releaseIdentity });
  return loadStoredBuildPackages({ orm, dataDir, logger, digests: packages });
}

/** Loads the exact digests chosen by the trusted startup composition. */
export async function loadStoredBuildPackages({
  orm,
  dataDir,
  logger,
  digests,
}: StoredBuildFiles & { digests: readonly string[] }): Promise<LoadedModulePackages> {
  try {
    const rows = new Map(
      (await modulePackageRepository(orm).findByDigests(digests)).map((row) => [row.digest, row]),
    );
    const selection = digests.map((digest) => {
      const stored = rows.get(digest);
      if (!stored) {
        logger.error({ digest, reason: "PACKAGE_MISSING" }, "Live build package unavailable");
        throw new LiveBuildStartupError("An active module package is missing from the catalog.");
      }
      return { moduleId: stored.module, version: stored.version, digest, fileId: stored.fileId };
    });
    const files = createFileStorageService();
    return await createModulePackageLoader({
      dataDir,
      logger,
      readFile: async (id) => (await files.readFile(orm, id))?.content ?? null,
    }).load(selection);
  } catch (error) {
    if (error instanceof ModulePackageRefused || error instanceof LiveBuildStartupError) {
      throw error;
    }
    logger.error({ reason: "PACKAGE_READ_FAILED" }, "Live build package unavailable");
    throw new LiveBuildStartupError("Live module packages could not be loaded.", { cause: error });
  }
}

interface StoredBuildFiles {
  orm: Orm;
  dataDir: string;
  logger: Logger;
}
