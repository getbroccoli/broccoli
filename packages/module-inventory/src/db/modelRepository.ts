import { and, anyOf, eq, ne, ormOf, sql, type Orm, type Tx } from "@getbroccoli/sdk/db";

import { inventoryAssets } from "./inventoryAssetsTable";
import { inventoryModels } from "./inventoryModelsTable";

export type Model = typeof inventoryModels.$inferSelect;
export type NewModel = Omit<typeof inventoryModels.$inferInsert, "id" | "createdAt">;

/** Reads and adds asset models. */
export interface ModelRepository {
  findByIds(ids: readonly string[]): Promise<Model[]>;
  insert(model: NewModel): Promise<Model>;
  /** The models' own names for those of these names taken in any case, keyed by the name in lower case; `exceptId`'s model is left out. */
  takenNames(names: readonly string[], exceptId?: string): Promise<Map<string, string>>;
  hasAssets(id: string): Promise<boolean>;
  /** Every model's id, for a workspace reset. */
  ids(): Promise<string[]>;
  /** Deletes every model. Assets must already be gone. */
  deleteAll(): Promise<void>;
}

export function modelRepository(db: Orm | Tx): ModelRepository {
  const orm = ormOf(db);
  return {
    findByIds: (ids) => orm.select().from(inventoryModels).where(anyOf(inventoryModels.id, ids)),
    insert: async (model) => {
      const [added] = await orm.insert(inventoryModels).values(model).returning();
      return added!;
    },
    takenNames: async (names, exceptId) => {
      const taken = await orm
        .select({ key: sql<string>`lower(${inventoryModels.name})`, name: inventoryModels.name })
        .from(inventoryModels)
        .where(
          and(
            sql`lower(${inventoryModels.name}) = any(${sql.param(names.map((name) => name.toLowerCase()))}::text[])`,
            exceptId === undefined ? undefined : ne(inventoryModels.id, exceptId),
          ),
        );
      return new Map(taken.map(({ key, name }) => [key, name]));
    },
    hasAssets: async (id) =>
      (
        await orm
          .select({ id: inventoryAssets.id })
          .from(inventoryAssets)
          .where(eq(inventoryAssets.modelId, id))
          .limit(1)
      ).length > 0,
    ids: async () =>
      (await orm.select({ id: inventoryModels.id }).from(inventoryModels)).map(({ id }) => id),
    deleteAll: async () => {
      await orm.delete(inventoryModels);
    },
  };
}
