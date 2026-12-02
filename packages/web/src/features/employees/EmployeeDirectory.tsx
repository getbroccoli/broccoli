import { useQuery } from "@apollo/client/react";
import { UserCircle, WarningCircle } from "@phosphor-icons/react";
import { useNavigate, useRouteContext, useRouterState, useSearch } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Button, DataTable, TableState } from "@getbroccoli/web-sdk/ui";

import {
  EmployeesDocument,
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
import { NoDepartmentEmployees } from "./NoDepartmentEmployees";
import { NoMatchingEmployees } from "./NoMatchingEmployees";
import { OrgChart } from "./OrgChart";
import { PeopleBulkBar } from "./PeopleBulkBar";
import { useCustomFieldPeople } from "./useCustomFieldPeople";

/**
 * The People directory: employees one page at a time, with sort, search and paging in the URL.
 * Admins also see who can sign in, and select people to invite, give a manager or move to other terms.
 */
export function EmployeeDirectory() {
  const { me, demoExpiresAt } = useRouteContext({ from: "/_authenticated" });
  const isAdmin = me.operations.includes("MANAGE_WORKSPACE");
  // Nobody signs in as the sample company's people, and nobody invites while acting as someone.
  const canInvite = isAdmin && !demoExpiresAt && !me.actingAs;
  const canGivePermissions = me.operations.includes("MANAGE_PERMISSIONS") && !me.actingAs;
  const [inviting, setInviting] = useState(false);
  const [changingTerms, setChangingTerms] = useState(false);
  // The chart belongs to the history entry it was opened on, so any navigation, including Back to
  // a profile, closes it instead of stacking the profile over it; its open state stays local.
  const routeKey = useRouterState({ select: (state) => state.location.state.key });
  const [chartOpenedOn, setChartOpenedOn] = useState<string>();
  const chartOpen = chartOpenedOn !== undefined && chartOpenedOn === routeKey;
  const search = useSearch({ from: "/_authenticated/people" });
  const navigate = useNavigate({ from: "/people" });
  // A selection belongs to the filter it was made under, so another filter starts a new one;
  // it is kept across pages, so one selection can span them.
  const filterKey = JSON.stringify([search.q ?? null, search.department ?? null]);
  const [selection, setSelection] = useState<{
    filterKey: string;
    ids: ReadonlySet<string>;
  }>({ filterKey, ids: NO_IDS });
  const select = (ids: ReadonlySet<string>) => setSelection({ filterKey, ids });
  // As the cache holds them now, so a status changed elsewhere shows and a removed person drops out;
  // a person moved out of the filtered department leaves it too, though the filter has not changed.
  const selected = useCachedEmployeeRows(
    selection.filterKey === filterKey ? selection.ids : NO_IDS,
  ).filter(({ department }) => matchesDepartment(search.department, department?.id));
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
  const customFields = useQuery(PeopleCustomFieldsDocument, { fetchPolicy: "cache-and-network" });
  const departments = useQuery(PeopleDepartmentsDocument, { fetchPolicy: "cache-and-network" });
  // The same colours the chips and the filter use, assigned in department name order.
  const departmentColourById = departmentColours(departments.data?.departments ?? []);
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
  // Opening People shows the cached page at once and the server's current one when it is back.
  const { data, previousData, error, loading, refetch } = useQuery(EmployeesDocument, {
    variables: toEmployeeListVariables(search),
    fetchPolicy: "cache-and-network",
    // A custom sort waits until the fields say People still shows it.
    skip: customSort && !sortListed,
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
  const namesLoading = useCustomFieldPeople(
    (rows ?? []).flatMap(({ fields }) =>
      fields.flatMap(({ field, valueJson }) =>
        listedPeople.has(field.id) ? [valueJson as string | null] : [],
      ),
    ),
  );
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
        isLoading={loading}
        toolbar={
          <PeopleToolbar
            query={search.q}
            onQueryChange={list.changeQuery}
            departments={departments.data?.departments ?? []}
            departmentsLoading={departments.loading}
            colourById={departmentColourById}
            department={search.department}
            onDepartmentChange={(department) => writeSearch({ department, after: undefined }, true)}
            canOpenChart={canOpenChart}
            onOpenChart={() => setChartOpenedOn(routeKey)}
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
          search.after ? (
            <TableState
              icon={UserCircle}
              title={t("people.emptyPage.title")}
              action={
                <Button variant="outline" size="sm" onClick={list.pager?.onFirst}>
                  {t("table.firstPage")}
                </Button>
              }
            />
          ) : search.q ? (
            <NoMatchingEmployees query={search.q} onClear={() => list.changeQuery(undefined)} />
          ) : search.department ? (
            <NoDepartmentEmployees
              onClear={() => writeSearch({ department: undefined, after: undefined }, true)}
            />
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

/** Whether a person's current department passes the filter; ids are lowercase and the URL's may not be. */
function matchesDepartment(
  filterDepartmentId: string | undefined,
  employeeDepartmentId: string | null | undefined,
): boolean {
  return (
    filterDepartmentId === undefined ||
    employeeDepartmentId?.toLowerCase() === filterDepartmentId.toLowerCase()
  );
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
