import type { ApolloCache } from "@apollo/client";

/**
 * Drops a closed screen run and its page. No garbage collection: the open run, written by
 * mutations alone, hangs off no query and would go too.
 */
export function evictScreenRun(cache: ApolloCache, id: string): void {
  cache.evict({ id: cache.identify({ __typename: "ScreenRun", id }) });
}
