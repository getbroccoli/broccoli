import { type ApolloCache, InMemoryCache } from "@apollo/client";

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

function screenRunCacheId(cache: ApolloCache, id: string): string {
  return cache.identify({ __typename: "ScreenRun", id })!;
}

/** Drops the page a task gave, so going back to it after its answer asks the server again. */
export function forgetTaskPage(cache: ApolloCache, taskId: string): void {
  cache.evict({ fieldName: "taskPage", args: { taskId } });
}
