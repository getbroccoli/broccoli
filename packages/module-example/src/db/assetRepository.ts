import { anyOf, type Orm, ormOf, type Tx } from "@broccoli/sdk/db";
import type { RecordScope } from "@broccoli/sdk/security";

import { exampleAssets } from "./exampleAssetsTable";

/** Reads assets, and deletes them all when the workspace resets; the example has no other writes yet. */
export interface AssetRepository {
  /** The assets among these ids, none when `scope` reaches nothing; assets are about nobody, so any read scope reaches them all. */
  findByIds(ids: readonly string[], scope?: RecordScope): Promise<Asset[]>;
  deleteAll(): Promise<void>;
}

export type Asset = typeof exampleAssets.$inferSelect;

export function assetRepository(db: Orm | Tx): AssetRepository {
  return {
    findByIds: async (ids, scope) =>
      scope === "none"
        ? []
        : ormOf(db).select().from(exampleAssets).where(anyOf(exampleAssets.id, ids)),
    deleteAll: async () => {
      await ormOf(db).delete(exampleAssets);
    },
  };
}
