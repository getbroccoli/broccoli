import { and, anyOf, eq, type Orm, ormOf, sql, type Tx } from "@getbroccoli/sdk/db";
import { inRecordScope, type RecordScope } from "@getbroccoli/sdk/security";

import { exampleItems } from "./exampleItemsTable";

/** Reads, adds and updates items, and deletes them all when the workspace resets. */
export interface ItemRepository {
  /** Adds the items in one insert, such as the example's demo data. */
  insertMany(items: readonly NewItem[]): Promise<void>;
  /** The items among these ids, only those `scope` reaches when given. */
  findByIds(ids: readonly string[], scope?: RecordScope): Promise<Item[]>;
  /** The items whose reference is `reference`, as a save checks whether another item holds it. */
  findByReference(reference: string): Promise<Item[]>;
  /**
   * The items among these ids, locked until the transaction ends; only those `scope` reaches when
   * given, as each item is once its lock is free, so a change committed meanwhile counts.
   */
  lockByIds(ids: readonly string[], scope?: RecordScope): Promise<Item[]>;
  /** Every item's id, for deleting what hangs off them before the items go. */
  ids(): Promise<string[]>;
  /**
   * Each of these assets' points on done items and on all items `scope` reaches, empty points
   * counting 0; assets without such items left out, all of them for a scope reaching no item.
   */
  pointsByAsset(assetIds: readonly string[], scope: RecordScope): Promise<Map<string, Points>>;
  setAssignee(id: string, assigneeId: string | null): Promise<void>;
  setAsset(id: string, assetId: string | null): Promise<void>;
  setMembers(id: string, memberIds: readonly string[]): Promise<void>;
  setNotes(id: string, notes: string | null): Promise<void>;
  setPoints(id: string, points: number | null): Promise<void>;
  setStatus(id: string, status: Item["status"]): Promise<void>;
  /** Writes the item's edited fields in one update; a field left out keeps its value. */
  saveEdits(
    id: string,
    edits: Partial<Pick<Item, "reference" | "status" | "points" | "notes">>,
  ): Promise<void>;
  deleteAll(): Promise<void>;
}

export type Item = typeof exampleItems.$inferSelect;

export type NewItem = typeof exampleItems.$inferInsert;

export type Points = { done: number; total: number };

export function itemRepository(db: Orm | Tx): ItemRepository {
  return {
    insertMany: async (items) => {
      await ormOf(db)
        .insert(exampleItems)
        .values([...items]);
    },
    findByIds: (ids, scope) =>
      ormOf(db)
        .select()
        .from(exampleItems)
        .where(
          and(anyOf(exampleItems.id, ids), scope && inRecordScope(scope, exampleItems.assigneeId)),
        ),
    findByReference: (reference) =>
      ormOf(db).select().from(exampleItems).where(eq(exampleItems.reference, reference)),
    lockByIds: (ids, scope) =>
      ormOf(db)
        .select()
        .from(exampleItems)
        .where(
          and(anyOf(exampleItems.id, ids), scope && inRecordScope(scope, exampleItems.assigneeId)),
        )
        .for("update"),
    ids: async () => {
      const rows = await ormOf(db).select({ id: exampleItems.id }).from(exampleItems);
      return rows.map(({ id }) => id);
    },
    pointsByAsset: async (assetIds, scope) => {
      if (scope === "none") return new Map();
      const rows = await ormOf(db)
        .select({
          assetId: exampleItems.assetId,
          done: sql`coalesce(sum(${exampleItems.points}) filter (where ${exampleItems.status} = 'done'), 0)`.mapWith(
            Number,
          ),
          total: sql`coalesce(sum(${exampleItems.points}), 0)`.mapWith(Number),
        })
        .from(exampleItems)
        .where(
          and(anyOf(exampleItems.assetId, assetIds), inRecordScope(scope, exampleItems.assigneeId)),
        )
        .groupBy(exampleItems.assetId);
      return new Map(rows.map(({ assetId, done, total }) => [assetId!, { done, total }]));
    },
    setAssignee: async (id, assigneeId) => {
      await ormOf(db).update(exampleItems).set({ assigneeId }).where(eq(exampleItems.id, id));
    },
    setAsset: async (id, assetId) => {
      await ormOf(db).update(exampleItems).set({ assetId }).where(eq(exampleItems.id, id));
    },
    setMembers: async (id, memberIds) => {
      await ormOf(db)
        .update(exampleItems)
        .set({ memberIds: [...memberIds] })
        .where(eq(exampleItems.id, id));
    },
    setNotes: async (id, notes) => {
      await ormOf(db).update(exampleItems).set({ notes }).where(eq(exampleItems.id, id));
    },
    setPoints: async (id, points) => {
      await ormOf(db).update(exampleItems).set({ points }).where(eq(exampleItems.id, id));
    },
    setStatus: async (id, status) => {
      await ormOf(db).update(exampleItems).set({ status }).where(eq(exampleItems.id, id));
    },
    saveEdits: async (id, edits) => {
      await ormOf(db).update(exampleItems).set(edits).where(eq(exampleItems.id, id));
    },
    deleteAll: async () => {
      await ormOf(db).delete(exampleItems);
    },
  };
}
