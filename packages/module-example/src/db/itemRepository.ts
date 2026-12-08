import { and, anyOf, eq, type Orm, ormOf, type Tx } from "@broccoli/sdk/db";
import { inRecordScope, type RecordScope } from "@broccoli/sdk/security";

import { exampleItems } from "./exampleItemsTable";

/** Reads and updates items, and deletes them all when the workspace resets. */
export interface ItemRepository {
  /** The items among these ids, only those `scope` reaches when given. */
  findByIds(ids: readonly string[], scope?: RecordScope): Promise<Item[]>;
  /**
   * The items among these ids, locked until the transaction ends; only those `scope` reaches when
   * given, as each item is once its lock is free, so a change committed meanwhile counts.
   */
  lockByIds(ids: readonly string[], scope?: RecordScope): Promise<Item[]>;
  /** Every item's id, for deleting what hangs off them before the items go. */
  ids(): Promise<string[]>;
  setAssignee(id: string, assigneeId: string | null): Promise<void>;
  setNotes(id: string, notes: string | null): Promise<void>;
  setStatus(id: string, status: Item["status"]): Promise<void>;
  deleteAll(): Promise<void>;
}

export type Item = typeof exampleItems.$inferSelect;

export function itemRepository(db: Orm | Tx): ItemRepository {
  return {
    findByIds: (ids, scope) =>
      ormOf(db)
        .select()
        .from(exampleItems)
        .where(
          and(anyOf(exampleItems.id, ids), scope && inRecordScope(scope, exampleItems.assigneeId)),
        ),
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
    setAssignee: async (id, assigneeId) => {
      await ormOf(db).update(exampleItems).set({ assigneeId }).where(eq(exampleItems.id, id));
    },
    setNotes: async (id, notes) => {
      await ormOf(db).update(exampleItems).set({ notes }).where(eq(exampleItems.id, id));
    },
    setStatus: async (id, status) => {
      await ormOf(db).update(exampleItems).set({ status }).where(eq(exampleItems.id, id));
    },
    deleteAll: async () => {
      await ormOf(db).delete(exampleItems);
    },
  };
}
