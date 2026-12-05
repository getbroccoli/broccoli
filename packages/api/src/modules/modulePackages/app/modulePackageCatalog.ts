import type { CatalogPackage, ModulePackageCatalog } from "../../../core/sandboxes";
import { modulePackageRepository, type StoredModulePackage } from "../db";

/** The module packages sandboxes build with. */
export const modulePackageCatalog: ModulePackageCatalog = {
  findByIds: async (db, ids) => (await modulePackageRepository(db).findByIds(ids)).map(catalogOf),
  findByDigests: async (db, digests) =>
    (await modulePackageRepository(db).findByDigests(digests)).map(catalogOf),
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
