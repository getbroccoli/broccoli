import type { CatalogPackage, ModulePackageCatalog } from "../../../core/sandboxes";
import { createFileStorageService } from "../../../core/files";
import { modulePackageRepository, type StoredModulePackage } from "../db";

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
