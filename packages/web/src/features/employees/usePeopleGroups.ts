import { NetworkStatus } from "@apollo/client";
// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- Each group reads its own pages on demand, which a rendered query cannot.
import { useApolloClient, useQuery, useReactiveVar } from "@apollo/client/react";
import type { DataTableGroup } from "@getbroccoli/web-sdk/ui";
import { useEffect, useRef } from "react";

import {
  EmployeesDocument,
  type EmployeesQuery,
  type EmployeesQueryVariables,
  PeopleDepartmentGroupsDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";
import { GROUP_PAGE_SIZE, groupMoreOf, useGroupRows } from "@/lib/listPage";

import { employeeListsRevision } from "./cache";
import type { EmployeeRow } from "./employeeColumns";
import type { EmployeeListSearch } from "./employeeListSearch";

type Node = EmployeesQuery["employees"]["edges"][number]["node"];

/** The id of the group of people in no department. */
const NO_DEPARTMENT = "none";

/** People grouped by department: each department's count, and the rows of each open one. */
function usePeopleGroups({
  grouped,
  folded,
  variables,
  skip,
}: {
  grouped: boolean;
  folded: readonly string[];
  /** The list's own query, which each group narrows to its department. */
  variables: EmployeesQueryVariables;
  skip: boolean;
}) {
  const client = useApolloClient();
  const groups = useQuery(PeopleDepartmentGroupsDocument, {
    variables: { filter: variables.filter },
    skip: skip || !grouped,
    // Counts change with every person added or moved, which no live nudge reports.
    fetchPolicy: "network-only",
  });
  // A saved person may have moved department: the counts, and so the open groups, read again.
  const revision = useReactiveVar(employeeListsRevision);
  const countedAt = useRef(revision);
  useEffect(() => {
    if (countedAt.current === revision) return;
    countedAt.current = revision;
    if (grouped) void groups.refetch();
    // Only a new revision reads the counts again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision]);
  const counted = grouped ? groups.data?.employeeDepartmentGroups : undefined;
  const loaded = useGroupRows<Node>({
    queryKey: JSON.stringify([grouped, variables.filter, variables.orderBy]),
    groupIds: counted?.map(({ department }) => department?.id ?? NO_DEPARTMENT),
    folded,
    refetching: groups.networkStatus === NetworkStatus.refetch,
    readPage: async (groupId, after) => {
      const department =
        groupId === NO_DEPARTMENT
          ? { field: "department", isEmpty: true }
          : { field: "department", equalsJson: groupId };
      // Through the cache, so a selected person's row is there for the bulk bar.
      const { data } = await client.query({
        query: EmployeesDocument,
        variables: {
          ...variables,
          first: GROUP_PAGE_SIZE,
          after,
          filter: {
            ...variables.filter,
            fields: [...(variables.filter?.fields ?? []), department],
          },
        },
        // A group's page must match its count, read from the server just now.
        fetchPolicy: "network-only",
      });
      const { edges, pageInfo } = data!.employees;
      return {
        rows: edges.map(({ node }) => node),
        endCursor: pageInfo.endCursor ?? null,
        hasNextPage: pageInfo.hasNextPage,
      };
    },
  });
  const states = counted?.map(({ department, count }) => {
    const id = department?.id ?? NO_DEPARTMENT;
    return { id, name: department?.name ?? null, count, rows: loaded.rowsOf(id) };
  });
  return {
    groups: states,
    folded,
    /** The open groups' loaded people, in the table's order. */
    openRows: states?.flatMap(({ id, rows }) => (folded.includes(id) ? [] : (rows?.rows ?? []))),
    /** How many people all the groups hold. */
    count: counted?.reduce((sum, { count }) => sum + count, 0),
    loading: groups.loading,
    error: groups.error,
    showMore: (groupId: string) => loaded.showMore(groupId),
    refetch: () => groups.refetch(),
  };
}

/** People's rows: one page of them, or department by department while the list is grouped. */
export function usePeopleRead(
  search: Pick<EmployeeListSearch, "group" | "folded" | "after">,
  variables: EmployeesQueryVariables,
  skip: boolean,
) {
  const byDepartment = search.group === "department";
  const folded = search.folded ?? [];
  const grouped = usePeopleGroups({ grouped: byDepartment, folded, variables, skip });
  const flat = useQuery(EmployeesDocument, { variables, skip: skip || byDepartment });
  const { error, loading, refetch } = byDepartment ? grouped : flat;
  return {
    byDepartment,
    flat,
    grouped,
    error,
    loading,
    refetch,
    loaded: byDepartment ? !!grouped.groups : !!flat.data,
    hasPeople: (flat.data?.employees.edges.length ?? 0) > 0 || (grouped.count ?? 0) > 0,
    /** Whether the list matches more people than it shows now. */
    matchesMore: byDepartment
      ? (grouped.count ?? 0) > (grouped.openRows?.length ?? 0)
      : !!flat.data?.employees.pageInfo.hasNextPage || !!search.after,
  };
}

/** The table's groups; a group's rows are undefined until each loaded person's row is in the cache. */
export function tableGroupsOf(
  { groups, folded, showMore }: ReturnType<typeof usePeopleGroups>,
  rows: readonly EmployeeRow[] | undefined,
  changeFolded: (folded: string[] | undefined) => void,
): DataTableGroup<EmployeeRow>[] | undefined {
  const rowById = new Map(rows?.map((row) => [row.id, row]));
  return groups?.map((group) => ({
    id: group.id,
    label: group.name ?? t("people.group.noDepartment"),
    count: group.count,
    rows: group.rows && rows && group.rows.rows.flatMap(({ id }) => rowById.get(id) ?? []),
    isCollapsed: folded.includes(group.id),
    onToggle: () => {
      const next = folded.includes(group.id)
        ? folded.filter((id) => id !== group.id)
        : [...folded, group.id];
      changeFolded(next.length > 0 ? next : undefined);
    },
    more: groupMoreOf(group.count, group.rows, () => showMore(group.id)),
  }));
}
