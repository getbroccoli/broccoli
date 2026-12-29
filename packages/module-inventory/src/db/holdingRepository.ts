import {
  and,
  anyOf,
  desc,
  eq,
  isNotNull,
  isNull,
  ormOf,
  type Orm,
  sql,
  type Tx,
} from "@getbroccoli/sdk/db";

import { inventoryHoldings } from "./inventoryHoldingsTable";

export type Holding = typeof inventoryHoldings.$inferSelect;
export type NewHolding = Omit<
  typeof inventoryHoldings.$inferInsert,
  | "id"
  | "createdAt"
  | "closedAt"
  | "until"
  | "outcome"
  | "conditionIn"
  | "locationId"
  | "takenBackById"
>;
/** How a holding ends. */
export type HoldingClosing = Pick<
  Holding,
  "until" | "outcome" | "conditionIn" | "locationId" | "takenBackById"
>;

/** Reads and writes the times people hold assets. */
export interface HoldingRepository {
  findByIds(ids: readonly string[]): Promise<Holding[]>;
  /** The holdings of these assets still open, at most one each. */
  findOpen(assetIds: readonly string[]): Promise<Holding[]>;
  /** When each of these assets was handed to its current holder, by asset id; one in stock is left out. */
  openedAt(assetIds: readonly string[]): Promise<Map<string, Date>>;
  /** The latest day one of these assets was given back, and which one; null when none was. */
  lastReturned(assetIds: readonly string[]): Promise<{ assetId: string; until: string } | null>;
  /**
   * The person's holdings opened, or closed, in the same transaction as this one, itself included:
   * the assets one email is about.
   */
  batchOf(holding: Holding, moment: "opened" | "closed"): Promise<Holding[]>;
  /** Opens holdings; a second open one for an asset fails on `ONE_OPEN_HOLDING_INDEX`. */
  insert(holdings: readonly NewHolding[]): Promise<Holding[]>;
  close(ids: readonly string[], closing: HoldingClosing): Promise<void>;
  /** Deletes every holding, so a reset can then delete the assets. */
  deleteAll(): Promise<void>;
}

export function holdingRepository(db: Orm | Tx): HoldingRepository {
  const orm = ormOf(db);
  return {
    findByIds: (ids) =>
      orm.select().from(inventoryHoldings).where(anyOf(inventoryHoldings.id, ids)),
    findOpen: (assetIds) =>
      orm
        .select()
        .from(inventoryHoldings)
        .where(and(anyOf(inventoryHoldings.assetId, assetIds), isNull(inventoryHoldings.until))),
    openedAt: async (assetIds) => {
      const open = await orm
        .select({ assetId: inventoryHoldings.assetId, createdAt: inventoryHoldings.createdAt })
        .from(inventoryHoldings)
        .where(and(anyOf(inventoryHoldings.assetId, assetIds), isNull(inventoryHoldings.until)));
      return new Map(open.map(({ assetId, createdAt }) => [assetId, createdAt]));
    },
    lastReturned: async (assetIds) => {
      const [last] = await orm
        .select({ assetId: inventoryHoldings.assetId, until: inventoryHoldings.until })
        .from(inventoryHoldings)
        .where(and(anyOf(inventoryHoldings.assetId, assetIds), isNotNull(inventoryHoldings.until)))
        .orderBy(desc(inventoryHoldings.until))
        .limit(1);
      return last ? { assetId: last.assetId, until: last.until! } : null;
    },
    batchOf: async (holding, moment) => {
      const at = moment === "opened" ? inventoryHoldings.createdAt : inventoryHoldings.closedAt;
      // Compared in SQL: a JavaScript date drops the microseconds.
      const batch = orm
        .select({ at })
        .from(inventoryHoldings)
        .where(eq(inventoryHoldings.id, holding.id));
      const holdings = await orm
        .select()
        .from(inventoryHoldings)
        .where(and(eq(inventoryHoldings.employeeId, holding.employeeId), eq(at, batch)))
        .orderBy(inventoryHoldings.title);
      // One closed before closing times were kept has none to share.
      return holdings.length > 0 ? holdings : [holding];
    },
    insert: (holdings) =>
      orm
        .insert(inventoryHoldings)
        .values([...holdings])
        .returning(),
    close: async (ids, closing) => {
      await orm
        .update(inventoryHoldings)
        .set({ ...closing, closedAt: sql`now()` })
        .where(anyOf(inventoryHoldings.id, ids));
    },
    deleteAll: async () => {
      await orm.delete(inventoryHoldings);
    },
  };
}
