import {
  and,
  anyOf,
  eq,
  isNotNull,
  isNull,
  lte,
  or,
  type Orm,
  ormOf,
  sql,
  type Tx,
} from "@getbroccoli/sdk/db";

import type { AssetStatus } from "../domain";
import { inventoryAssets } from "./inventoryAssetsTable";
import { inventoryHoldings } from "./inventoryHoldingsTable";
import { inventoryModels } from "./inventoryModelsTable";
import { inventoryTagCounter } from "./inventoryTagCounterTable";

/** A piece of SQL, as `sql` builds it. */
type Sql = ReturnType<typeof sql>;

export type Asset = typeof inventoryAssets.$inferSelect;
export type NewAsset = Omit<typeof inventoryAssets.$inferInsert, "id" | "createdAt" | "title">;
/** An asset's holder, or whom it is reserved for, and the fields that change with them. */
export type AssetHolding = Pick<
  Asset,
  | "status"
  | "holderId"
  | "holderSince"
  | "returnBy"
  | "reservedForId"
  | "reservedFrom"
  | "condition"
  | "locationId"
>;

/** Reads and writes assets, their tags and the titles that follow their model's name. */
export interface AssetRepository {
  /** The assets among these ids that `readable` reaches, every one without it. */
  findByIds(ids: readonly string[], readable?: Sql): Promise<Asset[]>;
  /** The assets with these ids, locked until the transaction ends. */
  lock(ids: readonly string[]): Promise<Asset[]>;
  /** Adds an asset titled after its model; a taken tag fails on `ASSET_TAG_INDEX`. */
  insert(asset: NewAsset): Promise<Asset>;
  /** The next number of the tag counter, counted in the caller's transaction. */
  nextTagNumber(): Promise<number>;
  /** Those of these tags an asset holds in any case, in lower case. */
  takenTags(tags: readonly string[]): Promise<Set<string>>;
  /** The assets with one of these serial numbers. */
  findBySerialNumbers(serialNumbers: readonly string[]): Promise<Asset[]>;
  /** Sets the tag and the title with it; a taken tag fails on `ASSET_TAG_INDEX`. */
  setTag(id: string, tag: string): Promise<void>;
  setStatus(id: string, status: AssetStatus): Promise<void>;
  /** Writes who holds these assets or waits for them, where they are kept and how they stand; what is left out stays. */
  setHolding(ids: readonly string[], holding: Partial<AssetHolding>): Promise<void>;
  /** The reserved assets to hand over by `day`, and those whose person was removed. */
  dueReservations(day: string): Promise<Pick<Asset, "id" | "locationId">[]>;
  /** Titles these assets, or every asset of `modelId`, after their model's current name. */
  retitle(where: { id: string } | { modelId: string }): Promise<void>;
  hasHoldings(id: string): Promise<boolean>;
  /** Everyone who holds an asset, once each. */
  holderIds(): Promise<string[]>;
  /** How many assets each of these models has. */
  countByModel(modelIds: readonly string[]): Promise<Map<string, number>>;
  /** How many assets each of these categories has, through the assets' models. */
  countByCategory(categoryIds: readonly string[]): Promise<Map<string, number>>;
  /** Every asset's id, for a workspace reset. */
  ids(): Promise<string[]>;
  /** Deletes every asset. Holdings must already be gone. */
  deleteAll(): Promise<void>;
  /** Puts the tag counter back to zero, so the next asset is 00001. */
  resetTagCounter(): Promise<void>;
}

export function assetRepository(db: Orm | Tx): AssetRepository {
  const orm = ormOf(db);
  return {
    findByIds: (ids, readable) =>
      orm
        .select()
        .from(inventoryAssets)
        .where(and(anyOf(inventoryAssets.id, ids), readable)),
    // In one order, so two people changing the same assets wait for each other.
    lock: (ids) =>
      orm
        .select()
        .from(inventoryAssets)
        .where(anyOf(inventoryAssets.id, ids))
        .orderBy(inventoryAssets.id)
        .for("update"),
    insert: async (asset) => {
      const [added] = await orm
        .insert(inventoryAssets)
        .values({ ...asset, title: titleSql(asset.modelId, sql`${asset.tag}`) })
        .returning();
      return added!;
    },
    nextTagNumber: async () => {
      const [counter] = await orm
        .update(inventoryTagCounter)
        .set({ last: sql`${inventoryTagCounter.last} + 1` })
        .returning({ last: inventoryTagCounter.last });
      return counter!.last;
    },
    takenTags: async (tags) => {
      const taken = await orm
        .select({ key: sql<string>`lower(${inventoryAssets.tag})` })
        .from(inventoryAssets)
        .where(
          sql`lower(${inventoryAssets.tag}) = any(${sql.param(tags.map((tag) => tag.toLowerCase()))}::text[])`,
        );
      return new Set(taken.map(({ key }) => key));
    },
    findBySerialNumbers: (serialNumbers) =>
      orm.select().from(inventoryAssets).where(anyOf(inventoryAssets.serialNumber, serialNumbers)),
    setTag: async (id, tag) => {
      await orm
        .update(inventoryAssets)
        .set({ tag, title: titleSql(inventoryAssets.modelId, sql`${tag}`) })
        .where(eq(inventoryAssets.id, id));
    },
    setStatus: async (id, status) => {
      await orm.update(inventoryAssets).set({ status }).where(eq(inventoryAssets.id, id));
    },
    setHolding: async (ids, holding) => {
      await orm.update(inventoryAssets).set(holding).where(anyOf(inventoryAssets.id, ids));
    },
    dueReservations: (day) =>
      orm
        .select({ id: inventoryAssets.id, locationId: inventoryAssets.locationId })
        .from(inventoryAssets)
        .where(
          and(
            eq(inventoryAssets.status, "RESERVED"),
            or(lte(inventoryAssets.reservedFrom, day), isNull(inventoryAssets.reservedForId)),
          ),
        ),
    retitle: async (where) => {
      await orm
        .update(inventoryAssets)
        .set({ title: titleSql(inventoryAssets.modelId, sql`${inventoryAssets.tag}`) })
        .where(
          "id" in where
            ? eq(inventoryAssets.id, where.id)
            : eq(inventoryAssets.modelId, where.modelId),
        );
    },
    hasHoldings: async (id) =>
      (
        await orm
          .select({ id: inventoryHoldings.id })
          .from(inventoryHoldings)
          .where(eq(inventoryHoldings.assetId, id))
          .limit(1)
      ).length > 0,
    holderIds: async () =>
      (
        await orm
          .selectDistinct({ holderId: inventoryAssets.holderId })
          .from(inventoryAssets)
          .where(isNotNull(inventoryAssets.holderId))
      ).map(({ holderId }) => holderId!),
    countByModel: async (modelIds) => {
      const rows = await orm
        .select({ modelId: inventoryAssets.modelId, count: sql<number>`count(*)::int` })
        .from(inventoryAssets)
        .where(anyOf(inventoryAssets.modelId, modelIds))
        .groupBy(inventoryAssets.modelId);
      return new Map(rows.map(({ modelId, count }) => [modelId, count]));
    },
    countByCategory: async (categoryIds) => {
      const rows = await orm
        .select({
          categoryId: inventoryModels.categoryId,
          count: sql<number>`count(*)::int`,
        })
        .from(inventoryAssets)
        .innerJoin(inventoryModels, eq(inventoryAssets.modelId, inventoryModels.id))
        .where(anyOf(inventoryModels.categoryId, categoryIds))
        .groupBy(inventoryModels.categoryId);
      return new Map(rows.map(({ categoryId, count }) => [categoryId, count]));
    },
    ids: async () =>
      (await orm.select({ id: inventoryAssets.id }).from(inventoryAssets)).map(({ id }) => id),
    deleteAll: async () => {
      await orm.delete(inventoryAssets);
    },
    resetTagCounter: async () => {
      await orm.update(inventoryTagCounter).set({ last: 0 });
    },
  };
}

/** "<model name> · <tag>", read from the model in the same statement. */
function titleSql(modelId: unknown, tag: Sql): Sql {
  return sql`(select ${inventoryModels.name} from ${inventoryModels} where ${inventoryModels.id} = ${modelId}) || ' · ' || ${tag}`;
}
