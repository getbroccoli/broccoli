// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- Select all reads the matching ids once, outside any rendered query.
import { useApolloClient, useReactiveVar } from "@apollo/client/react";
import { useCallback } from "react";

import {
  RecordListIdsDocument,
  type RecordListIdsQuery,
  type RecordListIdsQueryVariables,
} from "@/__generated__/graphql";
import { recordListsRevision } from "@/apollo";

/** Reads the ids of the first `limit` records the list matches, in its order, a hundred at a time. */
export function useReadIds({
  recordType,
  filter,
  order,
  search,
}: Pick<RecordListIdsQueryVariables, "recordType" | "filter" | "order" | "search">) {
  const client = useApolloClient();
  const queryKey = JSON.stringify({ recordType, filter, order, search });
  // A save that changes the list reads the ids again.
  const revision = useReactiveVar(recordListsRevision);
  return useCallback(
    async (limit: number) => {
      const ids: string[] = [];
      const read = (after: string | null) =>
        client.query({
          query: RecordListIdsDocument,
          variables: { ...(JSON.parse(queryKey) as RecordListIdsQueryVariables), after },
          // The ids must match the server now; they never need the cache.
          fetchPolicy: "no-cache",
        });
      let after: string | null = null;
      do {
        const page: RecordListIdsQuery["records"] = (await read(after)).data!.records;
        ids.push(...page.edges.map(({ node }) => node.id));
        after = page.pageInfo.hasNextPage ? (page.pageInfo.endCursor ?? null) : null;
      } while (after && ids.length < limit);
      return ids.slice(0, limit);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, queryKey, revision],
  );
}
