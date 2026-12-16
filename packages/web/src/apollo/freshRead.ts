import type { ApolloClient, DocumentNode, OperationVariables } from "@apollo/client";
import { canonicalStringify } from "@apollo/client/cache";
import { print } from "@apollo/client/utilities";

/** Reads one query from the API with its variables, sharing equivalent reads within one pass. */
export type FreshRead = (
  query: DocumentNode,
  variables: OperationVariables | undefined,
) => Promise<unknown>;

/**
 * Forces one network read per distinct document and variables for this pass, returning the same
 * promise, including its failure, to equivalent callers and never joining an earlier in-flight read.
 */
export function createFreshReads(client: ApolloClient): FreshRead {
  const reads = new Map<string, Promise<unknown>>();
  return (query, variables) => {
    const key = readKey(query, variables);
    let read = reads.get(key);
    if (!read) {
      read = client.query({
        query,
        variables,
        // A new read: one in flight may have asked before the event.
        fetchPolicy: "network-only",
        context: { queryDeduplication: false },
      });
      reads.set(key, read);
    }
    return read;
  };
}

/** The printed document and canonical variables, so only equivalent queries share a read. */
function readKey(query: DocumentNode, variables: OperationVariables | undefined): string {
  return canonicalStringify([print(query), variables ?? {}]);
}
