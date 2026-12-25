// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- Select all reads the matching people's ids once, outside any rendered query.
import { useApolloClient, useReactiveVar } from "@apollo/client/react";
import { useCallback, useState } from "react";

import { EmployeesDocument, type EmployeesQueryVariables } from "@/__generated__/graphql";
import { FRESH_READ, useSelectAll } from "@/lib/listPage";

import { employeeListsRevision } from "./cache";
import { type EmployeeRow, useCachedEmployeeRows } from "./employeeColumns";

const NO_IDS: ReadonlySet<string> = new Set();

export /** Keeps a selection across pages until its filter or list membership changes. */
function usePeopleSelection(filter: EmployeesQueryVariables["filter"]) {
  const revision = useReactiveVar(employeeListsRevision);
  const filterKey = JSON.stringify([filter, filter ? revision : 0]);
  const [selection, setSelection] = useState({ filterKey, ids: NO_IDS });
  const select = (ids: ReadonlySet<string>) => setSelection({ filterKey, ids });
  if (selection.filterKey !== filterKey) select(NO_IDS);
  const selected = useCachedEmployeeRows(
    selection.filterKey === filterKey ? selection.ids : NO_IDS,
  );
  return { selected, select };
}

export /** The table's checkboxes: admins only, and nobody can be picked while another filter's rows show. */
function employeeSelection(
  isAdmin: boolean,
  selectable: EmployeeRow[],
  select: (ids: ReadonlySet<string>) => void,
  disabled: boolean,
) {
  if (!isAdmin) return undefined;
  return {
    // The people still there, so removing the last one ends the selection.
    selectedIds: new Set(selectable.map(({ id }) => id)),
    onChange: select,
    rowLabel: ({ firstName, lastName }: EmployeeRow) => `${firstName} ${lastName}`,
    disabled,
  };
}

/** "Select all N" once every row on screen is selected and the list matches more people. */
export function usePeopleSelectAll({
  offered,
  rows,
  selectable,
  select,
  variables,
  matchesMore,
}: {
  /** False while nobody may select, or another query's rows show. */
  offered: boolean;
  rows: readonly EmployeeRow[] | undefined;
  selectable: readonly EmployeeRow[];
  select: (ids: ReadonlySet<string>) => void;
  variables: EmployeesQueryVariables;
  matchesMore: boolean;
}) {
  const selectedIds = new Set(selectable.map(({ id }) => id));
  return useSelectAll({
    offered:
      offered && matchesMore && !!rows?.length && rows.every(({ id }) => selectedIds.has(id)),
    readIds: useReadEmployeeIds(variables),
    selectedIds,
    select,
  });
}

/** Reads the ids of the first `limit` people the list matches; it also caches their rows for the bulk bar. */
function useReadEmployeeIds({ filter, orderBy }: EmployeesQueryVariables) {
  const client = useApolloClient();
  // A save that changes the list reads the ids again.
  const key = JSON.stringify([filter, orderBy, useReactiveVar(employeeListsRevision)]);
  return useCallback(
    async (limit: number) => {
      const { data } = await client.query({
        query: EmployeesDocument,
        variables: { filter, orderBy, first: limit },
        // The ids must match the server now, not an older page in the cache.
        fetchPolicy: "network-only",
        context: FRESH_READ,
      });
      return data!.employees.edges.map(({ node }) => node.id);
    },
    // Keyed by the query's text, as the variables are a new object on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, key],
  );
}
