import { ApplicationError } from "@broccoli/sdk";

import type { CatalogPackage, ModulePackageCatalog } from "../../../core/sandboxes";
import { createFileStorageService } from "../../../core/files";
import { modulePackageRepository, type StoredModulePackage } from "../db";
import { MAX_MIGRATION_PLAN_BYTES, refusalPhraseOf } from "../domain";
import { measurePackageMigrationPlan } from "./packageManifestReader";

const files = createFileStorageService();

/** The module packages sandboxes build with. */
export const modulePackageCatalog: ModulePackageCatalog = {
  findByIds: async (db, ids) => (await modulePackageRepository(db).findByIds(ids)).map(catalogOf),
  findByDigests: async (db, digests) =>
    (await modulePackageRepository(db).findByDigests(digests)).map(catalogOf),
  readBytes: async (db, digest) => {
    const [stored] = await modulePackageRepository(db).findByDigests([digest]);
    return stored ? ((await files.readFile(db, stored.fileId))?.content ?? null) : null;
  },
  async migrationPlanExceedsLimit(db, digests, limit = MAX_MIGRATION_PLAN_BYTES) {
    let encodedBytes = 2 + Math.max(0, digests.length - 1); // The array's brackets and commas.
    let hasLegacy = false;
    // One bounded archive worker at a time per prepare job.
    for (const digest of digests) {
      const bytes = await modulePackageCatalog.readBytes(db, digest);
      if (!bytes)
        throw new ApplicationError("NOT_FOUND", "A module package in this build is missing.");
      const measured = await measurePackageMigrationPlan(bytes, digest);
      if ("refusal" in measured) {
        throw new ApplicationError(
          "INVALID_INPUT",
          `A module package was refused: ${refusalPhraseOf(measured.refusal)}.`,
        );
      }
      if ("legacy" in measured) hasLegacy = true;
      else encodedBytes += measured.encodedBytes;
    }
    return !hasLegacy && encodedBytes > Math.min(limit, MAX_MIGRATION_PLAN_BYTES);
  },
  listNewest: async (db, input) =>
    (await modulePackageRepository(db).listNewest(input)).map((row) => ({
      ...catalogOf(row),
      submittedBy: { userId: row.submittedBy, displayName: row.submitterName },
      submittedAt: row.submittedAt,
    })),
};

function catalogOf(row: StoredModulePackage): CatalogPackage {
  return {
    packageId: row.id,
    module: row.module,
    version: row.version,
    digest: row.digest,
    viaAgentConnection: row.viaAgentConnection,
  };
}
