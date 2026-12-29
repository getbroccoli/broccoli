import { ormOf, sql, type Orm, type Tx } from "@getbroccoli/sdk/db";

import { inventoryModels } from "./inventoryModelsTable";
import { inventorySetup } from "./inventorySetupTable";

/** Keeps whether the company has finished setting up inventory. */
export interface SetupRepository {
  /** Whether setup was never finished and there are no models, so no assets either. */
  isUntouched(): Promise<boolean>;
  /** Marks setup finished; a later finish keeps the first one. */
  finish(): Promise<void>;
  /** Forgets that setup was finished, for a workspace reset. */
  clear(): Promise<void>;
}

export function setupRepository(db: Orm | Tx): SetupRepository {
  const orm = ormOf(db);
  return {
    isUntouched: async () => {
      const [started] = await orm
        .select({ id: sql`1` })
        .from(inventorySetup)
        .unionAll(orm.select({ id: sql`1` }).from(inventoryModels))
        .limit(1);
      return !started;
    },
    finish: async () => {
      await orm.insert(inventorySetup).values({}).onConflictDoNothing();
    },
    clear: async () => {
      await orm.delete(inventorySetup);
    },
  };
}
