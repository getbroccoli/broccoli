import { and, anyOf, eq, type Orm, ormOf, sql, type Tx } from "@getbroccoli/sdk/db";

import { exampleItems } from "./exampleItemsTable";

/** Reads, adds and updates items, and deletes them all when the workspace resets. */
export interface ItemRepository {
  /** Adds one item and returns it as stored. */
  insert(item: NewItem): Promise<Item>;
  /** Adds the items in one insert, such as the example's demo data. */
  insertMany(items: readonly NewItem[]): Promise<void>;
  /** The items among these ids, restricted to the given read condition when supplied. */
  findByIds(ids: readonly string[], readable?: ReturnType<typeof sql>): Promise<Item[]>;
  /** The items holding one of these references, restricted to the given read condition when supplied. */
  findByReferences(
    references: readonly string[],
    readable?: ReturnType<typeof sql>,
  ): Promise<Item[]>;
  /** The items among these ids, locked until the transaction ends. */
  lockByIds(ids: readonly string[]): Promise<Item[]>;
  /** Every item's id, for deleting what hangs off them before the items go. */
  ids(): Promise<string[]>;
  /**
   * Each of these assets' points on done items and on all items `readable` reaches, empty points
   * counting 0; assets without such items left out.
   */
  pointsByAsset(
    assetIds: readonly string[],
    readable: ReturnType<typeof sql>,
  ): Promise<Map<string, Points>>;
  setAssignee(id: string, assigneeId: string | null): Promise<void>;
  setAsset(id: string, assetId: string | null): Promise<void>;
  setMembers(id: string, memberIds: readonly string[]): Promise<void>;
  setNotes(id: string, notes: string | null): Promise<void>;
  setPoints(id: string, points: number | null): Promise<void>;
  setStatus(id: string, status: Item["status"]): Promise<void>;
  markShared(id: string): Promise<void>;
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
    insert: async (item) => {
      const [row] = await ormOf(db).insert(exampleItems).values(item).returning();
      return row!;
    },
    insertMany: async (items) => {
      await ormOf(db)
        .insert(exampleItems)
        .values([...items]);
    },
    findByIds: (ids, readable) =>
      ormOf(db)
        .select()
        .from(exampleItems)
        .where(and(anyOf(exampleItems.id, ids), readable)),
    findByReferences: (references, readable) =>
      ormOf(db)
        .select()
        .from(exampleItems)
        .where(and(anyOf(exampleItems.reference, references), readable)),
    lockByIds: (ids) =>
      ormOf(db).select().from(exampleItems).where(anyOf(exampleItems.id, ids)).for("update"),
    ids: async () => {
      const rows = await ormOf(db).select({ id: exampleItems.id }).from(exampleItems);
      return rows.map(({ id }) => id);
    },
    pointsByAsset: async (assetIds, readable) => {
      const rows = await ormOf(db)
        .select({
          assetId: exampleItems.assetId,
          done: sql`coalesce(sum(${exampleItems.points}) filter (where ${exampleItems.status} = 'done'), 0)`.mapWith(
            Number,
          ),
          total: sql`coalesce(sum(${exampleItems.points}), 0)`.mapWith(Number),
        })
        .from(exampleItems)
        .where(and(anyOf(exampleItems.assetId, assetIds), readable))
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
    markShared: async (id) => {
      await ormOf(db).update(exampleItems).set({ shared: "true" }).where(eq(exampleItems.id, id));
    },
    saveEdits: async (id, edits) => {
      await ormOf(db).update(exampleItems).set(edits).where(eq(exampleItems.id, id));
    },
    deleteAll: async () => {
      await ormOf(db).delete(exampleItems);
    },
  };
}
