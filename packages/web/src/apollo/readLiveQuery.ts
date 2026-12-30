import type { ApolloClient, ObservableQuery } from "@apollo/client";
import { canonicalStringify } from "@apollo/client/cache";
import { print } from "@apollo/client/utilities";

/** Share equivalent requests within one change or reconnect, never across events. */
export function createLiveQueryReader(client: ApolloClient) {
  const reads = new Map<string, Promise<unknown>>();
  return (query: ObservableQuery) => {
    // The card and list queue calls that arrive mid-read. A separate client.query
    // would hide this request from their loading state and could overwrite a later call.
    if (query.queryName === "YourAgent" || query.queryName === "YourAgentActivity") {
      return query.refetch().catch((error: unknown) => {
        // Replacing a grant unmounts its list and cancels that list's pending read.
        if (error instanceof DOMException && error.name === "AbortError") return;
        throw error;
      });
    }
    // Its screen doesn't watch the cache, so it would never see the answer.
    if (query.options.fetchPolicy === "no-cache") return Promise.resolve();
    const key = canonicalStringify([print(query.query), query.variables]);
    const read = reads.get(key) ?? readLiveQuery(client, query);
    reads.set(key, read);
    return read;
  };
}

/** Re-reads an open query after a record change or a stream reconnect. */
function readLiveQuery(client: ApolloClient, query: ObservableQuery): Promise<unknown> {
  return client.query({
    query: query.query,
    variables: query.variables,
    // A request already in flight may have read the record before the change.
    fetchPolicy: "network-only",
    context: { queryDeduplication: false },
  });
}
