import { UserCircle, WarningCircle } from "@phosphor-icons/react";
import {
  useNavigate,
  useRouteContext,
  useRouter,
  useRouterState,
  useSearch,
} from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Button, DataTable, TableState, type FilterChip } from "@getbroccoli/web-sdk/ui";

import { InviteDialog } from "@/features/invites";
import { t } from "@/i18n";
import { useListPage } from "@/lib/listPage";

import { PeopleToolbar } from "./PeopleToolbar";
import { PeopleToolbarEnd } from "./PeopleToolbarEnd";
import {
  DEFAULT_EMPLOYEE_LIST_SEARCH,
  isCustomSort,
  toEmployeeListVariables,
  type EmployeeListSearch,
} from "./employeeListSearch";
import { employeeColumns, useEmployeeRows } from "./employeeColumns";
import { ChangeTermsDialog } from "./ChangeTermsDialog";
import { NoFilteredEmployees } from "./NoFilteredEmployees";
import { NoMatchingEmployees } from "./NoMatchingEmployees";
import { OrgChart } from "./OrgChart";
import { PeopleBulkBar } from "./PeopleBulkBar";
import { usePeopleFilters } from "./usePeopleFilters";
import { useCustomFieldPeople } from "./useCustomFieldPeople";
import { tableGroupsOf, usePeopleRead } from "./usePeopleGroups";
import { employeeSelection, usePeopleSelectAll, usePeopleSelection } from "./usePeopleSelection";

/**
 * The People directory: employees one page at a time, with sort, search and paging in the URL.
 * Admins also see who can sign in, and select people to invite, give a manager or move to other terms.
 */
export function EmployeeDirectory() {
  // Each value on its own, as the route context is a new object on every navigation.
  const me = useRouteContext({ from: "/_authenticated", select: (context) => context.me });
  const demoExpiresAt = useRouteContext({
    from: "/_authenticated",
    select: (context) => context.demoExpiresAt,
  });
  const isAdmin = me.operations.includes("MANAGE_WORKSPACE");
  // Nobody signs in as the sample company's people, and nobody invites while acting as someone.
  const canInvite = isAdmin && !demoExpiresAt && !me.actingAs;
  const canGivePermissions = me.operations.includes("MANAGE_PERMISSIONS") && !me.actingAs;
  const [inviting, setInviting] = useState(false);
  const [changingTerms, setChangingTerms] = useState(false);
  const chart = useOrgChartOpen();
  // Only the list's own fields, so a panel's tab doesn't redraw the list.
  const search = useSearch({
    from: "/_authenticated/people",
    select: listSearchOf,
    structuralSharing: false,
  });
  const navigate = useNavigate({ from: "/people" });
  const writeSearch = useCallback(
    (patch: Partial<EmployeeListSearch>, replace: boolean) =>
      void navigate({
        // A pending search may finish after a person's panel opens.
        unsafeRelative: "path",
        search: (prev) => ({ ...prev, ...patch }),
        replace,
      }),
    [navigate],
  );
  const {
    customFields,
    departments,
    departmentColourById,
    fields,
    filter,
    waitingForFilters,
    filterError,
    retryFilters,
  } = usePeopleFilters(search.filter);
  const changeFilter = (filter: FilterChip[]) => writeSearch({ filter, after: undefined }, true);
  const variables = toEmployeeListVariables({ ...search, filter });
  const { selected, select } = usePeopleSelection(variables.filter);
  const listed = customFields.data?.customFields.filter(({ inList }) => inList);
  const customSort = isCustomSort(search.sort);
  const sortListed = !!listed?.some(({ id }) => id === search.sort);
  // A sort by a field People no longer shows, such as an old link's, becomes name order, from the
  // first page; only once the server says so, as cached fields may predate the field.
  useResetOnce(
    customSort && !!listed && !customFields.loading && !customFields.error && !sortListed,
    () => writeSearch({ sort: "name", after: undefined }, true),
  );
  // A custom sort waits until the fields say People still shows it.
  const waiting = waitingForFilters || !!filterError || (customSort && !sortListed);
  const read = usePeopleRead(search, variables, waiting);
  const { byDepartment, flat, grouped, error, loading, refetch, loaded } = read;
  const canAct = loaded && !waitingForFilters && !filterError && !error;
  const list = useListPage({
    search,
    writeSearch,
    current: flat.data?.employees,
    previous: flat.previousData?.employees,
    saved: SAVED_VIEW,
    // Without the fields a custom sort can't be shown, so the list offers to try again.
    error: filterError ?? error ?? (customSort && !sortListed ? customFields.error : undefined),
  });
  const rows = useEmployeeRows(byDepartment ? grouped.openRows : list.rows);
  // A readable row, or departments read with access, proves the existing people grant, also when a
  // filter leaves the table empty.
  const canOpenChart = read.hasPeople || Boolean(departments.data);
  // Until the current query returns, the table shows the previous filter's rows; nobody can act on them.
  const selectable = canAct ? selected : [];
  const columns = usePeopleColumns(listed, rows, departmentColourById, canInvite);
  const selectAll = usePeopleSelectAll({
    offered: isAdmin && canAct,
    rows,
    selectable,
    select,
    variables,
    matchesMore: read.matchesMore,
  });
  return (
    <>
      <DataTable
        tableId="people"
        columns={columns}
        selection={employeeSelection(isAdmin, selectable, select, !canAct)}
        bulkBar={
          <PeopleBulkBar
            employeeIds={selectable.map(({ id }) => id)}
            canInvite={canInvite}
            canGivePermissions={canGivePermissions}
            onChangeTerms={() => setChangingTerms(true)}
            onInvite={() => setInviting(true)}
            onDone={() => select(new Set())}
            selectAll={selectAll}
          />
        }
        rows={rows}
        groups={
          byDepartment
            ? tableGroupsOf(grouped, rows, (folded) => writeSearch({ folded }, true))
            : undefined
        }
        getRowId={(employee) => employee.id}
        onRowClick={(employee) =>
          void navigate({
            to: "/people/$employeeId",
            params: { employeeId: employee.id },
            search: (previous) => previous,
          })
        }
        sort={list.sort}
        onSortChange={list.changeSort}
        isLoading={loading || waitingForFilters}
        toolbarEnd={
          <PeopleToolbarEnd
            columns={columns}
            sort={list.sort}
            onSortChange={list.changeSort}
            onOpenChart={canOpenChart ? chart.open : undefined}
            grouped={byDepartment}
            onGroupedChange={(on) => writeSearch(groupedSearchOf(on), true)}
          />
        }
        toolbar={(actions) => (
          <PeopleToolbar
            query={search.q}
            onQueryChange={list.changeQuery}
            fields={fields}
            chips={search.filter}
            onFilterChange={changeFilter}
            customFieldsFailed={!listed && !customSort && !!customFields.error}
            onRetryCustomFields={() => void customFields.refetch()}
            actions={actions}
          />
        )}
        notice={
          // Only what failed: the list waits for the fields its custom sort needs.
          list.error
            ? errorNotice(
                filterError
                  ? retryFilters
                  : () => void (error ? refetch() : customFields.refetch()),
              )
            : undefined
        }
        emptyState={
          <PeopleEmptyState
            search={search}
            filtered={!!variables.filter?.fields}
            onClearFilter={() => changeFilter([])}
            onClearQuery={() => list.changeQuery(undefined)}
          />
        }
        pager={byDepartment ? undefined : list.pager}
      />
      {changingTerms && (
        <ChangeTermsDialog
          employeeIds={selectable.map(({ id }) => id)}
          open
          onOpenChange={setChangingTerms}
          onChanged={() => select(new Set())}
        />
      )}
      {chart.isOpen && (
        <OrgChart
          canManage={isAdmin}
          tableSearch={search.q}
          departments={departments.data?.departments ?? []}
          departmentsLoading={departments.loading}
          colourById={departmentColourById}
          onOpenChange={chart.close}
        />
      )}
      <InviteDialog
        people={selectable}
        open={inviting}
        onOpenChange={setInviting}
        onInvited={() => select(new Set())}
      />
    </>
  );
}

/** The table's columns, with the custom fields People lists. */
function usePeopleColumns(
  listed: Parameters<typeof employeeColumns>[2] | undefined,
  rows: Parameters<typeof personColumnValues>[0],
  departmentColourById: Parameters<typeof employeeColumns>[0],
  canInvite: boolean,
) {
  const listedPeople = new Set(listed?.flatMap(({ id, type }) => (type === "PERSON" ? [id] : [])));
  // The names of the people the page's person columns hold, in one read.
  const namesLoading = useCustomFieldPeople(personColumnValues(rows, listedPeople));
  return employeeColumns(departmentColourById, canInvite, listed ?? [], namesLoading);
}

/** Calls `reset` whenever `gone` turns true. */
function useResetOnce(gone: boolean, reset: () => void) {
  useEffect(() => {
    if (gone) reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change of `gone` resets
  }, [gone]);
}

/** Grouping by department, or not, starts from the first page with every group open. */
function groupedSearchOf(on: boolean): Partial<EmployeeListSearch> {
  return { group: on ? "department" : undefined, folded: undefined, after: undefined };
}

/** The search params the list reads, so a panel's tab doesn't redraw it. */
function listSearchOf({ q, sort, dir, after, filter, group, folded }: EmployeeListSearch) {
  return { q, sort, dir, after, filter, group, folded };
}

/** What the table says when the list holds nobody: on a later page, after a filter or search, or at all. */
function PeopleEmptyState({
  search,
  filtered,
  onClearFilter,
  onClearQuery,
}: {
  search: Pick<EmployeeListSearch, "after" | "q">;
  filtered: boolean;
  onClearFilter: () => void;
  onClearQuery: () => void;
}) {
  return search.after ? (
    <TableState icon={UserCircle} title={t("people.emptyPage.title")} />
  ) : filtered ? (
    <NoFilteredEmployees onClear={onClearFilter} />
  ) : search.q ? (
    <NoMatchingEmployees query={search.q} onClear={onClearQuery} />
  ) : (
    <TableState
      icon={UserCircle}
      title={t("people.empty.title")}
      detail={t("people.empty.detail")}
    />
  );
}

/** The values of the page's person columns, whose names one read fetches. */
function personColumnValues(
  rows: readonly { fields: readonly { field: { id: string }; valueJson: unknown }[] }[] | undefined,
  listedPeople: ReadonlySet<string>,
) {
  return (rows ?? []).flatMap(({ fields }) =>
    fields.flatMap(({ field, valueJson }) =>
      listedPeople.has(field.id) ? [valueJson as string | null] : [],
    ),
  );
}

/** The table's load failure, with a retry of whichever read failed. */
function errorNotice(retry: () => void) {
  return (
    <TableState
      isError
      icon={WarningCircle}
      title={t("people.error.title")}
      detail={t("people.error.detail")}
      action={
        <Button variant="outline" size="sm" onClick={retry}>
          {t("people.error.retry")}
        </Button>
      }
    />
  );
}

/** People opens on the view its person left it in; the filters start empty. */
const SAVED_VIEW = {
  listId: "people",
  defaults: { ...DEFAULT_EMPLOYEE_LIST_SEARCH, filter: [] },
};

/**
 * The org chart's open state. The chart belongs to the history entry it was opened on, so any
 * navigation, including Back to a profile, closes it instead of stacking the profile over it.
 */
function useOrgChartOpen() {
  const router = useRouter();
  const [openedOn, setOpenedOn] = useState<string>();
  // Selected as a yes or no, so the list doesn't redraw on every navigation, such as a panel's tab.
  const isOpen = useRouterState({
    select: (state) => openedOn !== undefined && state.location.state.key === openedOn,
  });
  return {
    isOpen,
    open: () => setOpenedOn(router.state.location.state.key),
    close: () => setOpenedOn(undefined),
  };
}
