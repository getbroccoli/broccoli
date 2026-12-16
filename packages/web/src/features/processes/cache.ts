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

/** Replaces or appends one saved view in a cached `listViews(listId)` array. */
export function putSavedListView(
  cache: ApolloCache,
  listId: string,
  listView: CachedListView,
): boolean {
  const cached = cache.readQuery({ query: ListViewsDocument, variables: { listId } });
  if (!cached) return false;
  const exists = cached.listViews.some(({ id }) => id === listView.id);
  const listViews = exists
    ? cached.listViews.map((row) => (row.id === listView.id ? listView : row))
    : [...cached.listViews, listView];
  cache.writeQuery({
    query: ListViewsDocument,
    variables: { listId },
    data: { listViews },
  });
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
