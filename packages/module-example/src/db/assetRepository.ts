import { anyOf, eq, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { RecordScope } from "@getbroccoli/sdk/security";

import { exampleAssets } from "./exampleAssetsTable";

/** Reads, adds and renames assets, and deletes them all when the workspace resets. */
export interface AssetRepository {
  /** The assets among these ids, none when `scope` reaches nothing; assets are about nobody, so any read scope reaches them all. */
  findByIds(ids: readonly string[], scope?: RecordScope): Promise<Asset[]>;
  /** Adds an asset; a taken name fails on `ASSET_NAME_INDEX`. */
  insert(name: string): Promise<Asset>;
  /** Renames the asset, null when none has this id; a taken name fails on `ASSET_NAME_INDEX`. */
  rename(id: string, name: string): Promise<Asset | null>;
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
    rename: async (id, name) => {
      const [asset] = await ormOf(db)
        .update(exampleAssets)
        .set({ name })
        .where(eq(exampleAssets.id, id))
        .returning();
      return asset ?? null;
    },
    deleteAll: async () => {
      await ormOf(db).delete(exampleAssets);
    },
  };
}
