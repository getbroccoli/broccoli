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
  type OrmTransaction,
  type Tx,
} from "@getbroccoli/sdk/db";

import { LIST_VIEW_NAME_UNIQUE, listViews, type ListViewLayout } from "./listViewsTable";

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
      layout?: ListViewLayout;
    },
    maxRows: number,
  ): Promise<StoredListView | null>;
  hideBuiltIn(
    userId: string,
    listId: string,
    builtIn: string,
    maxRows: number,
  ): Promise<StoredListView | null>;
  update(
    userId: string,
    listId: string,
    id: string,
    changes: ListViewChanges,
  ): Promise<StoredListView | undefined>;
  deleteById(userId: string, listId: string, id: string): Promise<StoredListView | undefined>;
  deleteBuiltIns(userId: string, listId: string): Promise<StoredListView[]>;
  reorder(userId: string, listId: string, ids: readonly string[]): Promise<StoredListView[] | null>;
}

export type StoredListView = typeof listViews.$inferSelect;
export type ListViewMeta = Pick<StoredListView, "id" | "name" | "builtIn" | "hidden">;
export type NewListView = Pick<
  typeof listViews.$inferInsert,
  "userId" | "listId" | "builtIn" | "basedOn" | "name" | "hidden" | "chips" | "layout"
>;
type ListViewChanges = Partial<Pick<StoredListView, "name" | "hidden" | "chips" | "layout">>;

export function listViewRepository(database: Orm | Tx): ListViewRepository {
  const db = ormOf(database);
  return {
    list: (userId, listId) => orderedRows(db, userId, listId),
    findMetaById: async (userId, listId, id) => {
      const [row] = await db
        .select({
          id: listViews.id,
          name: listViews.name,
          builtIn: listViews.builtIn,
          hidden: listViews.hidden,
        })
        .from(listViews)
        .where(and(eq(listViews.id, id), listScope(userId, listId)));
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
        .where(and(listScope(userId, listId), eq(listViews.builtIn, builtIn)));
      return row;
    },
    findById: async (userId, listId, id) => {
      const [row] = await db
        .select()
        .from(listViews)
        .where(and(eq(listViews.id, id), listScope(userId, listId)));
      return row;
    },
    findByBuiltIn: async (userId, listId, builtIn) => {
      const [row] = await db
        .select()
        .from(listViews)
        .where(and(listScope(userId, listId), eq(listViews.builtIn, builtIn)));
      return row;
    },
    insert: async (view, maxRows) => {
      return db.transaction(async (tx) => {
        await lockList(tx, view.userId, view.listId);
        if ((await countRows(tx, view.userId, view.listId)) >= maxRows) return null;
        const position = await nextPosition(tx, view.userId, view.listId);
        const [row] = await tx
          .insert(listViews)
          .values({ ...view, position })
          .returning();
        return row!;
      });
    },
    upsertBuiltIn: async (view, maxRows) => {
      return db.transaction(async (tx) => {
        await lockList(tx, view.userId, view.listId);
        const existing = await findBuiltInId(tx, view.userId, view.listId, view.builtIn);
        if (existing) {
          const [row] = await tx
            .update(listViews)
            .set({ name: view.name, chips: view.chips, layout: view.layout, hidden: false })
            .where(and(eq(listViews.id, existing), listScope(view.userId, view.listId)))
            .returning();
          return row!;
        }
        if ((await countRows(tx, view.userId, view.listId)) >= maxRows) return null;
        const position = await nextPosition(tx, view.userId, view.listId);
        const [row] = await tx
          .insert(listViews)
          .values({ ...view, hidden: false, position })
          .returning();
        return row!;
      });
    },
    hideBuiltIn: async (userId, listId, builtIn, maxRows) => {
      return db.transaction(async (tx) => {
        await lockList(tx, userId, listId);
        const existing = await findBuiltInId(tx, userId, listId, builtIn);
        if (existing) {
          const [row] = await tx
            .update(listViews)
            .set({ hidden: true, chips: null, layout: null })
            .where(and(eq(listViews.id, existing), listScope(userId, listId)))
            .returning();
          return row!;
        }
        if ((await countRows(tx, userId, listId)) >= maxRows) return null;
        const position = await nextPosition(tx, userId, listId);
        const [row] = await tx
          .insert(listViews)
          .values({ userId, listId, builtIn, name: null, hidden: true, chips: null, position })
          .returning();
        return row!;
      });
    },
    update: async (userId, listId, id, changes) =>
      db.transaction(async (tx) => {
        await lockList(tx, userId, listId);
        const [row] = await tx
          .update(listViews)
          .set(changes)
          .where(and(eq(listViews.id, id), listScope(userId, listId)))
          .returning();
        return row;
      }),
    deleteById: async (userId, listId, id) =>
      db.transaction(async (tx) => {
        await lockList(tx, userId, listId);
        const [row] = await tx
          .delete(listViews)
          .where(
            and(
              eq(listViews.id, id),
              listScope(userId, listId),
              or(isNull(listViews.builtIn), eq(listViews.hidden, false)),
            ),
          )
          .returning();
        return row;
      }),
    deleteBuiltIns: (userId, listId) =>
      db.transaction(async (tx) => {
        await lockList(tx, userId, listId);
        return tx
          .delete(listViews)
          .where(and(listScope(userId, listId), isNotNull(listViews.builtIn)))
          .returning();
      }),
    reorder: async (userId, listId, ids) => {
      const updated = await db.transaction(async (tx) => {
        await lockList(tx, userId, listId);
        const visible = await tx
          .select({ id: listViews.id })
          .from(listViews)
          .where(and(listScope(userId, listId), eq(listViews.hidden, false)));
        if (
          !sameIdSet(
            visible.map(({ id }) => id),
            ids,
          )
        )
          return null;
        await applyPositions(tx, userId, listId, ids);
        return true;
      });
      if (!updated) return null;
      return orderedRows(db, userId, listId);
    },
  };
}

function orderedRows(
  tx: Orm | OrmTransaction,
  userId: string,
  listId: string,
): Promise<StoredListView[]> {
  return tx
    .select()
    .from(listViews)
    .where(listScope(userId, listId))
    .orderBy(asc(listViews.position), asc(listViews.createdAt), asc(listViews.id));
}

function listScope(userId: string, listId: string) {
  return and(eq(listViews.userId, userId), eq(listViews.listId, listId));
}

async function findBuiltInId(
  tx: OrmTransaction,
  userId: string,
  listId: string,
  builtIn: string,
): Promise<string | undefined> {
  const [row] = await tx
    .select({ id: listViews.id })
    .from(listViews)
    .where(and(listScope(userId, listId), eq(listViews.builtIn, builtIn)));
  return row?.id;
}

function sameIdSet(visibleIds: readonly string[], ids: readonly string[]): boolean {
  if (visibleIds.length !== ids.length) return false;
  const visible = new Set(visibleIds);
  return ids.every((id) => visible.has(id));
}

async function applyPositions(
  tx: OrmTransaction,
  userId: string,
  listId: string,
  ids: readonly string[],
): Promise<void> {
  if (ids.length === 0) return;
  const positions = sql.join(
    ids.map((id, index) => sql`(${id}::uuid, ${index + 1}::int)`),
    sql`, `,
  );
  await tx.execute(sql`
    update ${listViews}
    set position = ordered.position
    from (values ${positions}) as ordered(id, position)
    where ${listViews.id} = ordered.id
      and ${listViews.userId} = ${userId}
      and ${listViews.listId} = ${listId}
      and ${listViews.position} is distinct from ordered.position
  `);
}

async function nextPosition(tx: OrmTransaction, userId: string, listId: string): Promise<number> {
  const [row] = await tx
    .select({ next: sql<number>`coalesce(max(${listViews.position}), 0) + 1` })
    .from(listViews)
    .where(listScope(userId, listId));
  return row?.next ?? 1;
}

async function lockList(tx: OrmTransaction, userId: string, listId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${userId}:${listId}`}))`);
}

async function countRows(tx: OrmTransaction, userId: string, listId: string): Promise<number> {
  const [row] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(listViews)
    .where(listScope(userId, listId));
  return row?.count ?? 0;
}

export function isListViewNameTaken(error: unknown): boolean {
  return isUniqueViolation(error, LIST_VIEW_NAME_UNIQUE);
}
