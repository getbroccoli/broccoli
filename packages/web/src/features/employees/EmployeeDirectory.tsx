import { useQuery, useReactiveVar } from "@apollo/client/react";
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

import { EmployeesDocument, type EmployeesQueryVariables } from "@/__generated__/graphql";
import { InviteDialog } from "@/features/invites";
import { t } from "@/i18n";
import { useListPage } from "@/lib/listPage";

import { PeopleToolbar } from "./PeopleToolbar";
import { PeopleToolbarEnd } from "./PeopleToolbarEnd";
import { employeeListsRevision } from "./cache";
import {
  DEFAULT_EMPLOYEE_LIST_SEARCH,
  isCustomSort,
  toEmployeeListVariables,
  type EmployeeListSearch,
} from "./employeeListSearch";
import {
  employeeColumns,
  type EmployeeRow,
  useCachedEmployeeRows,
  useEmployeeRows,
} from "./employeeColumns";
import { ChangeTermsDialog } from "./ChangeTermsDialog";
import { NoFilteredEmployees } from "./NoFilteredEmployees";
import { NoMatchingEmployees } from "./NoMatchingEmployees";
import { OrgChart } from "./OrgChart";
import { PeopleBulkBar } from "./PeopleBulkBar";
import { usePeopleFilters } from "./usePeopleFilters";
import { useCustomFieldPeople } from "./useCustomFieldPeople";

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
    select: ({ q, sort, dir, after, filter }) => ({ q, sort, dir, after, filter }),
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
  const sortGone =
    customSort && !!listed && !customFields.loading && !customFields.error && !sortListed;
  useEffect(() => {
    if (sortGone) writeSearch({ sort: "name", after: undefined }, true);
  }, [sortGone, writeSearch]);
  const { data, previousData, error, loading, refetch } = useQuery(EmployeesDocument, {
    variables,
    // A custom sort waits until the fields say People still shows it.
    skip: waitingForFilters || !!filterError || (customSort && !sortListed),
  });
  const canAct = !!data && !waitingForFilters && !filterError && !error;
  const list = useListPage({
    search,
    writeSearch,
    current: data?.employees,
    previous: previousData?.employees,
    saved: SAVED_VIEW,
    // Without the fields a custom sort can't be shown, so the list offers to try again.
    error: filterError ?? error ?? (customSort && !sortListed ? customFields.error : undefined),
  });
  const rows = useEmployeeRows(list.rows);
  // A readable row, or departments read with access, proves the existing people grant, also when a
  // filter leaves the table empty.
  const canOpenChart = (data?.employees.edges.length ?? 0) > 0 || Boolean(departments.data);
  // Until the current query returns, the table shows the previous filter's rows; nobody can act on them.
  const selectable = canAct ? selected : [];
  const listedPeople = new Set(listed?.flatMap(({ id, type }) => (type === "PERSON" ? [id] : [])));
  // The names of the people the page's person columns hold, in one read.
  const namesLoading = useCustomFieldPeople(personColumnValues(rows, listedPeople));
  const columns = employeeColumns(departmentColourById, canInvite, listed ?? [], namesLoading);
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
          />
        }
        rows={rows}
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
          list.error
            ? // Only what failed: the list waits for the fields its custom sort needs.
              errorNotice(
                filterError
                  ? retryFilters
                  : () => void (error ? refetch() : customFields.refetch()),
              )
            : undefined
        }
        emptyState={
          search.after ? (
            <TableState icon={UserCircle} title={t("people.emptyPage.title")} />
          ) : variables.filter?.fields ? (
            <NoFilteredEmployees onClear={() => changeFilter([])} />
          ) : search.q ? (
            <NoMatchingEmployees query={search.q} onClear={() => list.changeQuery(undefined)} />
          ) : (
            <TableState
              icon={UserCircle}
              title={t("people.empty.title")}
              detail={t("people.empty.detail")}
            />
          )
        }
        pager={list.pager}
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

/** Nobody selected, for a selection that belongs to another filter. */
/** People opens on the view its person left it in; the filters start empty. */
const SAVED_VIEW = {
  listId: "people",
  defaults: { ...DEFAULT_EMPLOYEE_LIST_SEARCH, filter: [] },
};

const NO_IDS: ReadonlySet<string> = new Set();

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

/** Keeps a selection across pages until its filter or list membership changes. */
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

/** The table's checkboxes: admins only, and nobody can be picked while another filter's rows show. */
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
