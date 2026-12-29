import type { ApolloCache, ApolloClient, ObservableQuery } from "@apollo/client";
import { canonicalStringify } from "@apollo/client/utilities";
import { BREAK, type DocumentNode, print, visit } from "graphql";

const currencyRevision = new WeakMap<ApolloClient, number>();

export function forgetCompanyCurrency(cache: ApolloCache): void {
  const id = cache.identify({ __typename: "Company", id: "company" });
  if (id) cache.evict({ id, fieldName: "currency" });
}

export function readsCompanyCurrency(query: DocumentNode): boolean {
  let readsCurrency = false;
  visit(query, {
    Field({ name }) {
      if (name.value === "recordTypes" || name.value === "currency") {
        readsCurrency = true;
        return BREAK;
      }
    },
  });
  return readsCurrency;
}

/** Shares fresh reads in one refresh and only caches answers from the latest refresh. */
export function startCurrencyRefresh(client: ApolloClient) {
  const revision = (currencyRevision.get(client) ?? 0) + 1;
  currencyRevision.set(client, revision);
  const reads = new Map<string, Promise<void>>();
  return ({ query, variables }: ObservableQuery): Promise<void> => {
    const key = `${print(query)}\n${canonicalStringify(variables)}`;
    const pending = reads.get(key);
    if (pending) return pending;
    const read = client
      .query({
        query,
        variables,
        // A superseded response must not write into the cache.
        fetchPolicy: "no-cache",
        context: { queryDeduplication: false },
      })
      .then(({ data }) => {
        if (currencyRevision.get(client) === revision)
          client.writeQuery({ query, variables, data });
      })
      .catch((error: unknown) => {
        if (currencyRevision.get(client) === revision) throw error;
      });
    reads.set(key, read);
    return read;
  };
}
