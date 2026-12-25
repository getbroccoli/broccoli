import type { ApolloClient } from "@apollo/client";
import { useApolloClient } from "@apollo/client/react";
import { useCallback } from "react";

/** Reads a query on demand, such as each group's own pages, which a rendered `useQuery` cannot. */
export function useReadQuery(): ApolloClient["query"] {
  return useApolloClient().query;
}

/** Reads open queries again, which the cache alone cannot do. */
export function useRefetchQueries(): ApolloClient["refetchQueries"] {
  const client = useApolloClient();
  return useCallback<ApolloClient["refetchQueries"]>(
    (options) => client.refetchQueries(options),
    [client],
  );
}
