import { useQuery } from "@apollo/client/react";
import { UserCircle, WarningCircle } from "@phosphor-icons/react";
import {
  useNavigate,
  useRouteContext,
  useRouter,
  useRouterState,
  useSearch,
} from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  Button,
  DataTable,
  isAvailable,
  TableState,
  type FilterChip,
} from "@getbroccoli/web-sdk/ui";

import {
  EmployeesDocument,
  LocationPickerDocument,
  PeopleCustomFieldsDocument,
  PeopleDepartmentsDocument,
} from "@/__generated__/graphql";
import { InviteDialog } from "@/features/invites";
import { t } from "@/i18n";
import { useListPage } from "@/lib/listPage";

import { departmentColours } from "./departmentColour";
import { PeopleToolbar } from "./PeopleToolbar";
import {
  isCustomSort,
  toEmployeeListVariables,
  type EmployeeListSearch,
} from "./employeeListSearch";
import {
  customFieldColumn,
  employeeColumns,
  type EmployeeRow,
  SIGN_IN_COLUMN,
  useCachedEmployeeRows,
  useEmployeeRows,
} from "./employeeColumns";
import { ChangeTermsDialog } from "./ChangeTermsDialog";
import { NoMatchingEmployees } from "./NoMatchingEmployees";
import { OrgChart } from "./OrgChart";
import { PeopleBulkBar } from "./PeopleBulkBar";
import { peopleFilterFields } from "./peopleFilterFields";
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
  // The chart belongs to the history entry it was opened on, so any navigation, including Back to
  // a profile, closes it instead of stacking the profile over it; its open state stays local.
  const router = useRouter();
  const [chartOpenedOn, setChartOpenedOn] = useState<string>();
  // Selected as a yes or no, so the list doesn't redraw on every navigation, such as a panel's tab.
  const chartOpen = useRouterState({
    select: (state) => chartOpenedOn !== undefined && state.location.state.key === chartOpenedOn,
  });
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
  const customFields = useQuery(PeopleCustomFieldsDocument);
  const departments = useQuery(PeopleDepartmentsDocument);
  const locations = useQuery(LocationPickerDocument);
  const changeFilter = (filter: FilterChip[]) => writeSearch({ filter, after: undefined }, true);
  // The same colours the chips and the filter use, assigned in department name order.
  const departmentColourById = departmentColours(departments.data?.departments ?? []);
  const fields = peopleFilterFields(
    departments.data?.departments,
    locations.data?.locations,
    customFields.data?.customFields,
    departmentColourById,
  );
  const filter = search.filter.filter((chip) => isAvailable(chip, fields));
  const variables = toEmployeeListVariables({ ...search, filter });
  const waitingForFilters = search.filter.some(({ field }) => {
    if (field === "department") return departments.loading && !departments.data;
    if (field === "location") return locations.loading && !locations.data;
    return field.includes(".") && customFields.loading && !customFields.data;
  });
  // Selection can span pages of one filter.
  const filterKey = JSON.stringify([search.q, search.filter, variables.filter?.fields]);
  const [selection, setSelection] = useState({ filterKey, ids: NO_IDS });
  const select = (ids: ReadonlySet<string>) => setSelection({ filterKey, ids });
  const selected = useCachedEmployeeRows(
    selection.filterKey === filterKey ? selection.ids : NO_IDS,
  );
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
    skip: waitingForFilters || (customSort && !sortListed),
  });
  const list = useListPage({
    search,
    writeSearch,
    current: data?.employees,
    previous: previousData?.employees,
    // Without the fields a custom sort can't be shown, so the list offers to try again.
    error: error ?? (customSort && !sortListed ? customFields.error : undefined),
  });
  const rows = useEmployeeRows(list.rows);
  // A readable row, or departments read with access, proves the existing people grant, also when a
  // filter leaves the table empty.
  const canOpenChart = (data?.employees.edges.length ?? 0) > 0 || Boolean(departments.data);
  // Until the current query returns, the table shows the previous filter's rows; nobody can act on them.
  const selectable = data ? selected : [];
  const listedPeople = new Set(listed?.flatMap(({ id, type }) => (type === "PERSON" ? [id] : [])));
  // The names of the people the page's person columns hold, in one read.
  const personFields = new Set(
    fields.filter(({ kind }) => kind === "person").map(({ name }) => name),
  );
  const namesLoading = useCustomFieldPeople([
    ...filter.flatMap((chip) =>
      personFields.has(chip.field) && Array.isArray(chip.value) ? (chip.value as string[]) : [],
    ),
    ...(rows ?? []).flatMap(({ fields }) =>
      fields.flatMap(({ field, valueJson }) =>
        listedPeople.has(field.id) ? [valueJson as string | null] : [],
      ),
    ),
  ]);
  return (
    <>
      <DataTable
        columns={[
          ...employeeColumns(departmentColourById),
          ...(canInvite ? [SIGN_IN_COLUMN] : []),
          ...(listed ?? []).map((field) => customFieldColumn(field, namesLoading)),
        ]}
        selection={employeeSelection(isAdmin, selectable, select, !data)}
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
        toolbar={
          <PeopleToolbar
            query={search.q}
            onQueryChange={list.changeQuery}
            fields={fields}
            chips={search.filter}
            onFilterChange={changeFilter}
            canOpenChart={canOpenChart}
            onOpenChart={() => setChartOpenedOn(router.state.location.state.key)}
            customFieldsFailed={!listed && !customSort && !!customFields.error}
            onRetryCustomFields={() => void customFields.refetch()}
          />
        }
        notice={
          list.error
            ? // Only what failed: the list waits for the fields its custom sort needs.
              errorNotice(() => void (error ? refetch() : customFields.refetch()))
            : undefined
        }
        emptyState={
          variables.filter?.fields ? (
            <TableState
              icon={UserCircle}
              title={t("people.empty.filters.title")}
              action={
                <Button variant="outline" size="sm" onClick={() => changeFilter([])}>
                  {t("filters.clear")}
                </Button>
              }
            />
          ) : search.after ? (
            <TableState icon={UserCircle} title={t("people.emptyPage.title")} />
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
      {chartOpen && (
        <OrgChart
          canManage={isAdmin}
          tableSearch={search.q}
          departments={departments.data?.departments ?? []}
          departmentsLoading={departments.loading}
          colourById={departmentColourById}
          onOpenChange={() => setChartOpenedOn(undefined)}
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
const NO_IDS: ReadonlySet<string> = new Set();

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
