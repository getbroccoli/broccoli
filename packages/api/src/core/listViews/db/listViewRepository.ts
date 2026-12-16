import {
  and,
  asc,
  eq,
  isNotNull,
  isUniqueViolation,
  ormOf,
  sql,
  type Orm,
  type Tx,
} from "@getbroccoli/sdk/db";

import { LIST_VIEW_NAME_UNIQUE, listViews } from "./listViewsTable";

/** Storage for each person's list views, scoped by person and list. */
export interface ListViewRepository {
  list(userId: string, listId: string): Promise<StoredListView[]>;
  findById(userId: string, listId: string, id: string): Promise<StoredListView | undefined>;
  findByBuiltIn(
    userId: string,
    listId: string,
    builtIn: string,
  ): Promise<StoredListView | undefined>;
  insert(view: NewListView): Promise<StoredListView>;
  upsertBuiltIn(view: {
    userId: string;
    listId: string;
    builtIn: string;
    name: string;
    chips: unknown[];
  }): Promise<StoredListView>;
  hideBuiltIn(userId: string, listId: string, builtIn: string): Promise<StoredListView>;
  update(id: string, changes: ListViewChanges): Promise<StoredListView | undefined>;
  deleteById(userId: string, listId: string, id: string): Promise<StoredListView | undefined>;
  deleteBuiltIns(userId: string, listId: string): Promise<StoredListView[]>;
}

export type StoredListView = typeof listViews.$inferSelect;
export type NewListView = Pick<
  typeof listViews.$inferInsert,
  "userId" | "listId" | "builtIn" | "name" | "hidden" | "chips"
>;
type ListViewChanges = Partial<Pick<StoredListView, "name" | "hidden" | "chips">>;

export function listViewRepository(database: Orm | Tx): ListViewRepository {
  const db = ormOf(database);
  return {
    list: (userId, listId) =>
      db
        .select()
        .from(listViews)
        .where(and(eq(listViews.userId, userId), eq(listViews.listId, listId)))
        .orderBy(asc(listViews.createdAt), asc(listViews.id)),
    findById: async (userId, listId, id) => {
      const [row] = await db
        .select()
        .from(listViews)
        .where(
          and(eq(listViews.id, id), eq(listViews.userId, userId), eq(listViews.listId, listId)),
        );
      return row;
    },
    findByBuiltIn: async (userId, listId, builtIn) => {
      const [row] = await db
        .select()
        .from(listViews)
        .where(
          and(
            eq(listViews.userId, userId),
            eq(listViews.listId, listId),
            eq(listViews.builtIn, builtIn),
          ),
        );
      return row;
    },
    insert: async (view) => {
      const [row] = await db.insert(listViews).values(view).returning();
      return row!;
    },
    upsertBuiltIn: async (view) => {
      const [row] = await db
        .insert(listViews)
        .values({ ...view, hidden: false })
        .onConflictDoUpdate({
          target: [listViews.userId, listViews.listId, listViews.builtIn],
          targetWhere: sql`${listViews.builtIn} is not null`,
          set: { name: view.name, chips: view.chips, hidden: false },
        })
        .returning();
      return row!;
    },
    hideBuiltIn: async (userId, listId, builtIn) => {
      const [row] = await db
        .insert(listViews)
        .values({ userId, listId, builtIn, name: null, hidden: true, chips: null })
        .onConflictDoUpdate({
          target: [listViews.userId, listViews.listId, listViews.builtIn],
          targetWhere: sql`${listViews.builtIn} is not null`,
          set: { hidden: true, chips: null },
        })
        .returning();
      return row!;
    },
    update: async (id, changes) => {
      const [row] = await db.update(listViews).set(changes).where(eq(listViews.id, id)).returning();
      return row;
    },
    deleteById: async (userId, listId, id) => {
      const [row] = await db
        .delete(listViews)
        .where(
          and(eq(listViews.id, id), eq(listViews.userId, userId), eq(listViews.listId, listId)),
        )
        .returning();
      return row;
    },
    deleteBuiltIns: (userId, listId) =>
      db
        .delete(listViews)
        .where(
          and(
            eq(listViews.userId, userId),
            eq(listViews.listId, listId),
            isNotNull(listViews.builtIn),
          ),
        )
        .returning(),
  };
}

export function isListViewNameTaken(error: unknown): boolean {
  return isUniqueViolation(error, LIST_VIEW_NAME_UNIQUE);
}
