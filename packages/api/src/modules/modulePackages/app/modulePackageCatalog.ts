import { ApplicationError } from "@getbroccoli/sdk";

import type { CatalogPackage, ModulePackageCatalog } from "../../../core/sandboxes";
import { createFileStorageService } from "../../../core/files";
import { modulePackageRepository, type StoredModulePackage } from "../db";
import { MAX_BUILD_UNPACKED_BYTES, MAX_MIGRATION_PLAN_BYTES, refusalPhraseOf } from "../domain";
import { measurePackageMigrationPlan } from "./packageManifestReader";

const files = createFileStorageService();

/** The module packages sandboxes build with. */
export const modulePackageCatalog: ModulePackageCatalog = {
  findByIds: async (db, ids) =>
    (await modulePackageRepository(db).findByIds(ids)).map((row) => ({
      ...catalogOf(row),
      uploadedBy: row.submittedBy,
    })),
  findByDigests: async (db, digests) =>
    (await modulePackageRepository(db).findByDigests(digests)).map(catalogOf),
  readBytes: async (db, digest) => {
    const [stored] = await modulePackageRepository(db).findByDigests([digest]);
    return stored ? ((await files.readFile(db, stored.fileId))?.content ?? null) : null;
  },
  async inspectFreshBuild(
    db,
    { packages: digests, releaseIdentity },
    { migrationPlanSizeLimit = MAX_MIGRATION_PLAN_BYTES, stillCurrent } = {},
  ) {
    let encodedBytes = 2 + Math.max(0, digests.length - 1); // The array's brackets and commas.
    let unpackedBytes = 0;
    let declared = releaseIdentity !== undefined && digests.length > 0;
    // At most one bounded archive worker for this inspection.
    for (const digest of digests) {
      if (stillCurrent && !(await stillCurrent())) return "SUPERSEDED";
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
      unpackedBytes += measured.unpackedBytes;
      if (unpackedBytes > MAX_BUILD_UNPACKED_BYTES) return "ARCHIVES_TOO_LARGE";
      if ("legacy" in measured) declared = false;
      else encodedBytes += measured.encodedBytes;
    }
    if (!declared) return "BROWSABLE";
    return encodedBytes > Math.min(migrationPlanSizeLimit, MAX_MIGRATION_PLAN_BYTES)
      ? "PLAN_TOO_LARGE"
      : "DECLARED";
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
