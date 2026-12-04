import { type ApolloCache, InMemoryCache } from "@apollo/client";

/**
 * Keeps an open screen run while its page shows: only mutations write it, so no query reaches it,
 * and another feature's `cache.gc()` would collect it and blank the page.
 */
export function retainScreenRun(cache: ApolloCache, id: string): void {
  if (cache instanceof InMemoryCache) cache.retain(screenRunCacheId(cache, id));
}

/** Drops a closed or ended screen run and its page. */
export function evictScreenRun(cache: ApolloCache, id: string): void {
  const cacheId = screenRunCacheId(cache, id);
  if (cache instanceof InMemoryCache) cache.release(cacheId);
  cache.evict({ id: cacheId });
}

function screenRunCacheId(cache: ApolloCache, id: string): string {
  return cache.identify({ __typename: "ScreenRun", id })!;
}
