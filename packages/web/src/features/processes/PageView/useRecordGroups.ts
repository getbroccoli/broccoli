import { NetworkStatus } from "@apollo/client";
// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- Each group reads its own pages on demand, which a rendered query cannot.
import { useApolloClient, useQuery, useReactiveVar } from "@apollo/client/react";
import { useEffect, useRef } from "react";

import {
  type RecordFieldFilter,
  RecordListGroupsDocument,
  type RecordListRowsQuery,
  RecordListRowsDocument,
  type RecordListRowsQueryVariables,
} from "@/__generated__/graphql";
import { recordListsRevision } from "@/apollo";
import { GROUP_PAGE_SIZE, type GroupRows, useGroupRows } from "@/lib/listPage";

type Edge = RecordListRowsQuery["records"]["edges"][number];

/** A group of a grouped list: its value, how many records hold it, and its loaded rows. */
export type RecordGroupState = {
  id: string;
  value: unknown;
  count: number;
  label: string | null;
  rows: GroupRows<Edge> | undefined;
};

/** A grouped list's groups, counted on the server, and the rows of each open one. */
export function useRecordGroups({
  field,
  folded,
  rows: variables,
  skip,
}: {
  /** The field the list groups by; undefined when it does not group. */
  field: string | undefined;
  folded: readonly string[];
  /** The list's own rows query, which each group narrows to its value. */
  rows: Omit<RecordListRowsQueryVariables, "after" | "first">;
  skip: boolean;
}) {
  const client = useApolloClient();
  const groups = useQuery(RecordListGroupsDocument, {
    variables: {
      recordType: variables.recordType,
      field: field ?? "",
      filter: variables.filter,
      search: variables.search,
    },
    skip: skip || !field,
    // Counts change with every record added or changed, which the cached rows do not show.
    fetchPolicy: variables.search ? "no-cache" : "network-only",
  });
  // A record changed elsewhere may have moved group: the counts, and so the open groups, read again.
  const revision = useReactiveVar(recordListsRevision);
  const countedAt = useRef(revision);
  useEffect(() => {
    if (countedAt.current === revision) return;
    countedAt.current = revision;
    if (field && !skip) void groups.refetch();
    // Only a new revision reads the counts again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision]);
  const counted = field ? groups.data?.recordGroups : undefined;
  const valueById = new Map(counted?.map(({ valueJson }) => [idOf(valueJson), valueJson ?? null]));
  const loaded = useGroupRows<Edge>({
    queryKey: JSON.stringify([field, variables]),
    groupIds: counted?.map(({ valueJson }) => idOf(valueJson)),
    folded,
    refetching: groups.networkStatus === NetworkStatus.refetch,
    readPage: async (groupId, after) => {
      const { data } = await client.query({
        query: RecordListRowsDocument,
        variables: {
          ...variables,
          filter: [
            ...[variables.filter ?? []].flat(),
            groupFilterOf(field!, valueById.get(groupId)),
          ],
          first: GROUP_PAGE_SIZE,
          after,
        },
        // Rows hold only the fields asked for, so they stay out of the cache, as the list's own do.
        fetchPolicy: "no-cache",
      });
      const { edges, pageInfo } = data!.records;
      return {
        rows: edges,
        endCursor: pageInfo.endCursor ?? null,
        hasNextPage: pageInfo.hasNextPage,
      };
    },
  });
  const states: RecordGroupState[] | undefined = counted?.map(({ valueJson, count, label }) => {
    const id = idOf(valueJson);
    return { id, value: valueJson ?? null, count, label: label ?? null, rows: loaded.rowsOf(id) };
  });

  return {
    groups: states,
    loading: groups.loading,
    networkStatus: groups.networkStatus,
    error: groups.error,
    data: groups.data,
    showMore: (group: RecordGroupState) => loaded.showMore(group.id),
    /** Reads the counts and every open group's first page again. */
    refetch: () => groups.refetch(),
  };
}

/** The condition a group adds to the list's filter: its value, or no value for the empty group. */
export function groupFilterOf(field: string, value: unknown): RecordFieldFilter {
  return value === null || value === undefined
    ? { field, isEmpty: true }
    : { field, equalsJson: value };
}

function idOf(value: unknown): string {
  return JSON.stringify(value ?? null);
}
