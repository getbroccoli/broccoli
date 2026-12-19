import {
  and,
  anyOf,
  desc,
  eq,
  isNotNull,
  isNull,
  ormOf,
  type Orm,
  type Tx,
} from "@getbroccoli/sdk/db";

import { inventoryHoldings } from "./inventoryHoldingsTable";

export type Holding = typeof inventoryHoldings.$inferSelect;
export type NewHolding = Omit<
  typeof inventoryHoldings.$inferInsert,
  "id" | "createdAt" | "until" | "outcome" | "conditionIn" | "locationId" | "takenBackById"
>;
/** How a holding ends. */
export type HoldingClosing = Pick<
  Holding,
  "until" | "outcome" | "conditionIn" | "locationId" | "takenBackById"
>;

/** Reads and writes the times people hold assets. */
export interface HoldingRepository {
  findByIds(ids: readonly string[]): Promise<Holding[]>;
  /** The asset's holding still open, if any. */
  findOpen(assetId: string): Promise<Holding | null>;
  /** The day the asset's last holder gave it back, or null when nobody has. */
  lastUntil(assetId: string): Promise<string | null>;
  /** Opens a holding; a second open one for the asset fails on `ONE_OPEN_HOLDING_INDEX`. */
  insert(holding: NewHolding): Promise<Holding>;
  close(id: string, closing: HoldingClosing): Promise<void>;
  /** Deletes every holding, so a reset can then delete the assets. */
  deleteAll(): Promise<void>;
}

export function holdingRepository(db: Orm | Tx): HoldingRepository {
  const orm = ormOf(db);
  return {
    findByIds: (ids) =>
      orm.select().from(inventoryHoldings).where(anyOf(inventoryHoldings.id, ids)),
    findOpen: async (assetId) => {
      const [holding] = await orm
        .select()
        .from(inventoryHoldings)
        .where(and(eq(inventoryHoldings.assetId, assetId), isNull(inventoryHoldings.until)));
      return holding ?? null;
    },
    lastUntil: async (assetId) => {
      const [last] = await orm
        .select({ until: inventoryHoldings.until })
        .from(inventoryHoldings)
        .where(and(eq(inventoryHoldings.assetId, assetId), isNotNull(inventoryHoldings.until)))
        .orderBy(desc(inventoryHoldings.until))
        .limit(1);
      return last?.until ?? null;
    },
    insert: async (holding) => {
      const [added] = await orm.insert(inventoryHoldings).values(holding).returning();
      return added!;
    },
    close: async (id, closing) => {
      await orm.update(inventoryHoldings).set(closing).where(eq(inventoryHoldings.id, id));
    },
    deleteAll: async () => {
      await orm.delete(inventoryHoldings);
    },
  };
}
