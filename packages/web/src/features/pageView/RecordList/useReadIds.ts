import { useCallback } from "react";

import {
  RecordListIdsDocument,
  type RecordListIdsQuery,
  type RecordListIdsQueryVariables,
} from "@/__generated__/graphql";
import { useReadQuery } from "@/apollo";
import { FRESH_READ } from "@/lib/listPage";

/** Reads the ids of the first `limit` records the list matches, in its order, a hundred at a time. */
export function useReadIds({
  recordType,
  filter,
  order,
  search,
}: Pick<RecordListIdsQueryVariables, "recordType" | "filter" | "order" | "search">) {
  const readQuery = useReadQuery();
  const queryKey = JSON.stringify({ recordType, filter, order, search });
  return useCallback(
    async (limit: number) => {
      const ids: string[] = [];
      const read = (after: string | null) =>
        readQuery({
          query: RecordListIdsDocument,
          variables: { ...(JSON.parse(queryKey) as RecordListIdsQueryVariables), after },
          // The ids must match the server now; they never need the cache.
          fetchPolicy: "no-cache",
          context: FRESH_READ,
        });
      let after: string | null = null;
      do {
        const page: RecordListIdsQuery["records"] = (await read(after)).data!.records;
        ids.push(...page.edges.map(({ node }) => node.id));
        after = page.pageInfo.hasNextPage ? (page.pageInfo.endCursor ?? null) : null;
      } while (after && ids.length < limit);
      return ids.slice(0, limit);
    },
    [readQuery, queryKey],
  );
}
