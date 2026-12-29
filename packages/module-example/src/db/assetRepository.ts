import { anyOf, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { RecordScope } from "@getbroccoli/sdk/security";

import { exampleAssets } from "./exampleAssetsTable";

/** Reads and adds assets, and deletes them all when the workspace resets. */
export interface AssetRepository {
  /** The assets among these ids, none when `scope` reaches nothing; assets are about nobody, so any read scope reaches them all. */
  findByIds(ids: readonly string[], scope?: RecordScope): Promise<Asset[]>;
  insert(name: string): Promise<Asset>;
  deleteAll(): Promise<void>;
}

export type Asset = typeof exampleAssets.$inferSelect;

export function assetRepository(db: Orm | Tx): AssetRepository {
  return {
    findByIds: async (ids, scope) =>
      scope === "none"
        ? []
        : ormOf(db).select().from(exampleAssets).where(anyOf(exampleAssets.id, ids)),
    insert: async (name) => {
      const [asset] = await ormOf(db).insert(exampleAssets).values({ name }).returning();
      return asset!;
    },
    deleteAll: async () => {
      await ormOf(db).delete(exampleAssets);
    },
  };
}
