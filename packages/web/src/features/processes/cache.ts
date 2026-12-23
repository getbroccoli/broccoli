import { type ApolloCache, InMemoryCache } from "@apollo/client";
import { evictRecord } from "@getbroccoli/web-sdk/data";

import {
  ListViewsDocument,
  type ListViewsQuery,
  RecordRowTitleFragmentDoc,
} from "@/__generated__/graphql";

type CachedListView = ListViewsQuery["listViews"][number];

/**
 * Keeps an open screen run while its page shows: only mutations write it, so no query reaches it,
 * and another feature's `cache.gc()` would collect it and blank the page.
 */
export function retainScreenRun(cache: ApolloCache, id: string): void {
  if (cache instanceof InMemoryCache) cache.retain(screenRunCacheId(cache, id));
}

/** Drops a screen run the page left and its page. */
export function evictScreenRun(cache: ApolloCache, id: string): void {
  const cacheId = screenRunCacheId(cache, id);
  if (cache instanceof InMemoryCache) cache.release(cacheId);
  cache.evict({ id: cacheId });
}

/** The title of a linked record the cache holds, such as one its picker loaded; null otherwise. */
export function cachedRecordTitle(
  cache: ApolloCache,
  recordType: string,
  id: string,
): string | null {
  const row = cache.readFragment({
    // A record port row is keyed by its record type and id, so one type's records never merge.
    id: cache.identify({ __typename: "RecordRow", recordType, id }),
    fragment: RecordRowTitleFragmentDoc,
  });
  return row?.title ?? null;
}

function screenRunCacheId(cache: ApolloCache, id: string): string {
  return cache.identify({ __typename: "ScreenRun", id })!;
}

/** Drops the page a task gave, so going back to it after its answer asks the server again. */
export function forgetTaskPage(cache: ApolloCache, taskId: string): void {
  cache.evict({ fieldName: "taskPage", args: { taskId } });
}

/** Replaces or inserts one saved view in a cached `listViews(listId)` array by position. */
export function putSavedListView(
  cache: ApolloCache,
  listId: string,
  listView: CachedListView,
): boolean {
  const cached = cache.readQuery({ query: ListViewsDocument, variables: { listId } });
  if (!cached) return false;
  const exists = cached.listViews.some(({ id }) => id === listView.id);
  const listViews = exists
    ? cached.listViews.map((row) =>
        row.id === listView.id
          ? {
              ...row,
              name: listView.name,
              hidden: listView.hidden,
              chips: listView.chips,
              layout: listView.layout,
            }
          : row,
      )
    : insertByPosition(cached.listViews, listView);
  cache.writeQuery({
    query: ListViewsDocument,
    variables: { listId },
    data: { listViews },
  });
  return true;
}

/** The name a person's saved view has now, if the cached list holds it. */
export function savedListViewName(
  cache: ApolloCache,
  listId: string,
  target: { id: string } | { builtIn: string },
): string | undefined {
  const cached = cache.readQuery({ query: ListViewsDocument, variables: { listId } });
  const row = cached?.listViews.find((row) =>
    "id" in target ? row.id === target.id : row.builtIn === target.builtIn,
  );
  return row?.name ?? undefined;
}

/** Replaces a cached list with a fresh snapshot from the server. */
export function replaceSavedListViews(
  cache: ApolloCache,
  listId: string,
  listViews: CachedListView[],
): void {
  cache.writeQuery({ query: ListViewsDocument, variables: { listId }, data: { listViews } });
}

/** A stable signature of the cached row ids, to detect membership writes during a read. */
export function cachedListViewIdsKey(cache: ApolloCache, listId: string): string {
  const cached = cache.readQuery({ query: ListViewsDocument, variables: { listId } });
  return (cached?.listViews ?? [])
    .map(({ id }) => id)
    .sort()
    .join("\u0000");
}

/** Drops the cached list so the next read asks the server after an abandoned write settles. */
export function forgetSavedListViews(cache: ApolloCache, listId: string): void {
  cache.evict({ fieldName: "listViews", args: { listId } });
}

/** Rewrites cached views in the returned order when the row sets still match. */
export function rememberReorderedListViews(
  cache: ApolloCache,
  listId: string,
  rows: readonly { id: string; position: number }[],
): boolean {
  const cached = cache.readQuery({ query: ListViewsDocument, variables: { listId } });
  if (!cached || rows.length !== cached.listViews.length) return false;
  const byId = new Map(cached.listViews.map((row) => [row.id, row] as const));
  const seen = new Set<string>();
  const listViews: CachedListView[] = [];
  for (const row of rows) {
    const cachedRow = byId.get(row.id);
    if (!cachedRow || seen.has(row.id)) return false;
    seen.add(row.id);
    listViews.push({ ...cachedRow, position: row.position });
  }
  if (seen.size !== cached.listViews.length) return false;
  cache.writeQuery({ query: ListViewsDocument, variables: { listId }, data: { listViews } });
  return true;
}

/** Removes a deleted own view, or replaces/appends the hidden row a module view delete returns. */
export function removeDeletedListView(
  cache: ApolloCache,
  listId: string,
  deletedListViewId: string | null,
  listView: CachedListView | null,
): boolean {
  if (deletedListViewId) {
    const cached = cache.readQuery({ query: ListViewsDocument, variables: { listId } });
    if (cached) {
      cache.writeQuery({
        query: ListViewsDocument,
        variables: { listId },
        data: { listViews: cached.listViews.filter(({ id }) => id !== deletedListViewId) },
      });
    }
    evictRecord(cache, "ListView", deletedListViewId);
    return Boolean(cached);
  }
  return listView ? putSavedListView(cache, listId, listView) : false;
}

/** Removes the restored built-in rows from a cached `listViews(listId)` array. */
export function removeRestoredListViews(
  cache: ApolloCache,
  listId: string,
  deletedListViewIds: readonly string[],
): boolean {
  const cached = cache.readQuery({ query: ListViewsDocument, variables: { listId } });
  const removed = new Set(deletedListViewIds);
  const builtInIds = (cached?.listViews ?? [])
    .filter(({ builtIn }) => builtIn !== null)
    .map(({ id }) => id);
  if (cached) {
    cache.writeQuery({
      query: ListViewsDocument,
      variables: { listId },
      data: {
        listViews: cached.listViews.filter(
          ({ id, builtIn }) => builtIn === null && !removed.has(id),
        ),
      },
    });
  }
  for (const id of new Set([...removed, ...builtInIds])) evictRecord(cache, "ListView", id);
  return Boolean(cached);
}

function insertByPosition(rows: readonly CachedListView[], row: CachedListView): CachedListView[] {
  const index = rows.findIndex((existing) => existing.position > row.position);
  if (index < 0) return [...rows, row];
  return [...rows.slice(0, index), row, ...rows.slice(index)];
}
