import { and, anyOf, eq, ne, ormOf, type Orm, type Tx } from "@getbroccoli/sdk/db";

import { inventoryAssets } from "./inventoryAssetsTable";
import { inventoryModels } from "./inventoryModelsTable";

export type Model = typeof inventoryModels.$inferSelect;
export type NewModel = Omit<typeof inventoryModels.$inferInsert, "id" | "createdAt">;

/** Reads and adds asset models. */
export interface ModelRepository {
  findByIds(ids: readonly string[]): Promise<Model[]>;
  insert(model: NewModel): Promise<Model>;
  /** Which of these names a model has, leaving out the model `exceptId`. */
  takenNames(names: readonly string[], exceptId?: string): Promise<Set<string>>;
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
        .select({ name: inventoryModels.name })
        .from(inventoryModels)
        .where(
          and(
            anyOf(inventoryModels.name, names),
            exceptId === undefined ? undefined : ne(inventoryModels.id, exceptId),
          ),
        );
      return new Set(taken.map(({ name }) => name));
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
