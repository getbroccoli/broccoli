import { useTablePages } from "@getbroccoli/web-sdk/data";
import { useQuery, useReactiveVar } from "@apollo/client/react";
import type { DataTableGroup } from "@getbroccoli/web-sdk/ui";

import {
  EmployeesDocument,
  type EmployeesQuery,
  type EmployeesQueryVariables,
  PeopleDepartmentGroupsDocument,
} from "@/__generated__/graphql";
import { recordListsRevision, useReadQuery } from "@/apollo";
import { t } from "@/i18n";
import { FRESH_READ, groupMoreOf, useGroupRows } from "@/lib/listPage";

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
  const readQuery = useReadQuery();
  const groups = useQuery(PeopleDepartmentGroupsDocument, {
    variables: { filter: variables.filter },
    skip: skip || !grouped,
    // Counts change with every person added or moved, which no live nudge reports.
    fetchPolicy: "network-only",
    context: FRESH_READ,
  });
  const counted = grouped ? groups.data?.employeeDepartmentGroups : undefined;
  const loaded = useGroupRows<Node>({
    rowId: (row) => row.id,
    queryKey: JSON.stringify([grouped, variables.filter, variables.orderBy]),
    counts: skip || !grouped ? null : groups,
    groupIds: counted?.map(({ department }) => department?.id ?? NO_DEPARTMENT),
    folded,
    // A person saved here or by someone else may have moved department.
    revision: useReactiveVar(employeeListsRevision) + useReactiveVar(recordListsRevision),
    readPage: async (groupId, page) => {
      const department =
        groupId === NO_DEPARTMENT
          ? { field: "department", isEmpty: true }
          : { field: "department", equalsJson: groupId };
      // Through the cache, so a selected person's row is there for the bulk bar.
      const { data } = await readQuery({
        query: EmployeesDocument,
        variables: {
          ...variables,
          ...page,
          filter: {
            ...variables.filter,
            fields: [...(variables.filter?.fields ?? []), department],
          },
        },
        // A group's page must match its count, read from the server just now.
        fetchPolicy: "network-only",
        context: FRESH_READ,
      });
      const { edges, pageInfo } = data!.employees;
      return { rows: edges.map(({ node }) => node), pageInfo };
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
  const pages = useTablePages(
    flat,
    (data) => data.employees,
    (row) => row.id,
    { revision: useReactiveVar(employeeListsRevision) + useReactiveVar(recordListsRevision) },
  );
  const { error, loading, refetch } = byDepartment ? grouped : flat;
  return {
    byDepartment,
    flat,
    pages,
    grouped,
    error,
    loading,
    refetch,
    count: search.after
      ? undefined
      : byDepartment
        ? { loaded: grouped.count }
        : { loaded: pages.connection?.edges.length, more: pages.connection?.pageInfo.hasNextPage },
    loaded: byDepartment ? !!grouped.groups : !!flat.data,
    hasPeople: (flat.data?.employees.edges.length ?? 0) > 0 || (grouped.count ?? 0) > 0,
    /** Whether the list matches more people than it shows now. */
    matchesMore: byDepartment
      ? (grouped.count ?? 0) > (grouped.openRows?.length ?? 0)
      : !!pages.connection?.pageInfo.hasNextPage || !!search.after,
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
