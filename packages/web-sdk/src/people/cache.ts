import type { ApolloCache } from "@apollo/client";

/**
 * Drops every cached page of history, so each reads again when shown: a change that returns no
 * history line, such as a move to other terms, wrote one.
 */
export function forgetHistory(cache: ApolloCache): void {
  cache.evict({ id: "ROOT_QUERY", fieldName: "recordHistory" });
  cache.gc();
}
