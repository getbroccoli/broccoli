import {
  and,
  asc,
  eq,
  isNotNull,
  isNull,
  isUniqueViolation,
  or,
  ormOf,
  sql,
  type Orm,
  type Tx,
} from "@getbroccoli/sdk/db";

import { LIST_VIEW_NAME_UNIQUE, listViews } from "./listViewsTable";

/** Storage for each person's list views, scoped by person and list. */
export interface ListViewRepository {
  list(userId: string, listId: string): Promise<StoredListView[]>;
  findMetaById(userId: string, listId: string, id: string): Promise<ListViewMeta | undefined>;
  findMetaByBuiltIn(
    userId: string,
    listId: string,
    builtIn: string,
  ): Promise<ListViewMeta | undefined>;
  findById(userId: string, listId: string, id: string): Promise<StoredListView | undefined>;
  findByBuiltIn(
    userId: string,
    listId: string,
    builtIn: string,
  ): Promise<StoredListView | undefined>;
  insert(view: NewListView, maxRows: number): Promise<StoredListView | null>;
  upsertBuiltIn(
    view: {
      userId: string;
      listId: string;
      builtIn: string;
      name: string;
      chips: unknown[];
    },
    maxRows: number,
  ): Promise<StoredListView | null>;
  hideBuiltIn(
    userId: string,
    listId: string,
    builtIn: string,
    maxRows: number,
  ): Promise<StoredListView | null>;
  update(id: string, changes: ListViewChanges): Promise<StoredListView | undefined>;
  deleteById(userId: string, listId: string, id: string): Promise<StoredListView | undefined>;
  deleteBuiltIns(userId: string, listId: string): Promise<StoredListView[]>;
}

export type StoredListView = typeof listViews.$inferSelect;
export type ListViewMeta = Pick<StoredListView, "id" | "name" | "builtIn" | "hidden">;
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
    findMetaById: async (userId, listId, id) => {
      const [row] = await db
        .select({
          id: listViews.id,
          name: listViews.name,
          builtIn: listViews.builtIn,
          hidden: listViews.hidden,
        })
        .from(listViews)
        .where(
          and(eq(listViews.id, id), eq(listViews.userId, userId), eq(listViews.listId, listId)),
        );
      return row;
    },
    findMetaByBuiltIn: async (userId, listId, builtIn) => {
      const [row] = await db
        .select({
          id: listViews.id,
          name: listViews.name,
          builtIn: listViews.builtIn,
          hidden: listViews.hidden,
        })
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
    insert: async (view, maxRows) => {
      return db.transaction(async (tx) => {
        await lockList(tx, view.userId, view.listId);
        if ((await countRows(tx, view.userId, view.listId)) >= maxRows) return null;
        const [row] = await tx.insert(listViews).values(view).returning();
        return row!;
      });
    },
    upsertBuiltIn: async (view, maxRows) => {
      return db.transaction(async (tx) => {
        await lockList(tx, view.userId, view.listId);
        const [existing] = await tx
          .select({ id: listViews.id })
          .from(listViews)
          .where(
            and(
              eq(listViews.userId, view.userId),
              eq(listViews.listId, view.listId),
              eq(listViews.builtIn, view.builtIn),
            ),
          );
        if (!existing && (await countRows(tx, view.userId, view.listId)) >= maxRows) {
          return null;
        }
        const [row] = await tx
          .insert(listViews)
          .values({ ...view, hidden: false })
          .onConflictDoUpdate({
            target: [listViews.userId, listViews.listId, listViews.builtIn],
            targetWhere: sql`${listViews.builtIn} is not null`,
            set: { name: view.name, chips: view.chips, hidden: false },
          })
          .returning();
        return row!;
      });
    },
    hideBuiltIn: async (userId, listId, builtIn, maxRows) => {
      return db.transaction(async (tx) => {
        await lockList(tx, userId, listId);
        const [existing] = await tx
          .select({ id: listViews.id })
          .from(listViews)
          .where(
            and(
              eq(listViews.userId, userId),
              eq(listViews.listId, listId),
              eq(listViews.builtIn, builtIn),
            ),
          );
        if (!existing && (await countRows(tx, userId, listId)) >= maxRows) return null;
        const [row] = await tx
          .insert(listViews)
          .values({ userId, listId, builtIn, name: null, hidden: true, chips: null })
          .onConflictDoUpdate({
            target: [listViews.userId, listViews.listId, listViews.builtIn],
            targetWhere: sql`${listViews.builtIn} is not null`,
            set: { hidden: true, chips: null },
          })
          .returning();
        return row!;
      });
    },
    update: async (id, changes) => {
      const [row] = await db.update(listViews).set(changes).where(eq(listViews.id, id)).returning();
      return row;
    },
    deleteById: async (userId, listId, id) => {
      const [row] = await db
        .delete(listViews)
        .where(
          and(
            eq(listViews.id, id),
            eq(listViews.userId, userId),
            eq(listViews.listId, listId),
            or(isNull(listViews.builtIn), eq(listViews.hidden, false)),
          ),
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

async function lockList(
  tx: Parameters<Parameters<Orm["transaction"]>[0]>[0],
  userId: string,
  listId: string,
): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${userId}:${listId}`}))`);
}

async function countRows(
  tx: Parameters<Parameters<Orm["transaction"]>[0]>[0],
  userId: string,
  listId: string,
): Promise<number> {
  const [row] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(listViews)
    .where(and(eq(listViews.userId, userId), eq(listViews.listId, listId)));
  return row?.count ?? 0;
}

export function isListViewNameTaken(error: unknown): boolean {
  return isUniqueViolation(error, LIST_VIEW_NAME_UNIQUE);
}
