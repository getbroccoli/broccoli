import { useQuery } from "@apollo/client/react";
import { UserCircle, WarningCircle } from "@phosphor-icons/react";
import { useNavigate, useRouteContext, useSearch } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { BulkBar, Button, DataTable, TableSearchField, TableState } from "@broccoli/web-sdk/ui";

import { EmployeesDocument, PeopleCustomFieldsDocument } from "@/__generated__/graphql";
import { InviteDialog } from "@/features/invites";
import { t } from "@/i18n";
import { SEARCH_MAX_LENGTH, useListPage } from "@/lib/listPage";

import {
  isCustomSort,
  toEmployeeListVariables,
  type EmployeeListSearch,
} from "./employeeListSearch";
import {
  customFieldColumn,
  EMPLOYEE_COLUMNS,
  SIGN_IN_COLUMN,
  useCachedEmployeeRows,
  useEmployeeRows,
} from "./employeeColumns";
import { ChangeTermsDialog } from "./ChangeTermsDialog";
import { NoMatchingEmployees } from "./NoMatchingEmployees";
import { SetManagersButton } from "./SetManagersButton";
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
  // Kept across pages, so a selection can span them.
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  // As the cache holds them now, so a status changed elsewhere shows and a removed person drops out.
  const selected = useCachedEmployeeRows(selectedIds);
  const [inviting, setInviting] = useState(false);
  const [changingTerms, setChangingTerms] = useState(false);
  const search = useSearch({ from: "/_authenticated/people" });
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
  const customFields = useQuery(PeopleCustomFieldsDocument, { fetchPolicy: "cache-and-network" });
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
          ...EMPLOYEE_COLUMNS,
          ...(canInvite ? [SIGN_IN_COLUMN] : []),
          ...(listed ?? []).map((field) => customFieldColumn(field, namesLoading)),
        ]}
        selection={
          isAdmin
            ? {
                // The people still there, so removing the last one ends the selection.
                selectedIds: new Set(selected.map(({ id }) => id)),
                onChange: setSelectedIds,
                rowLabel: ({ firstName, lastName }) => `${firstName} ${lastName}`,
              }
            : undefined
        }
        bulkBar={
          <BulkBar
            count={selected.length}
            actions={
              <>
                <Button size="sm" variant="outline" onClick={() => setChangingTerms(true)}>
                  {t("changeTerms.bulk.button")}
                </Button>
                <SetManagersButton
                  employeeIds={selected.map(({ id }) => id)}
                  onSet={() => setSelectedIds(new Set())}
                />
                {canInvite && (
                  <Button size="sm" onClick={() => setInviting(true)}>
                    {t("invites.bulk.invite")}
                  </Button>
                )}
              </>
            }
            onClear={() => setSelectedIds(new Set())}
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
          <>
            <TableSearchField
              query={search.q}
              onQueryChange={list.changeQuery}
              label={t("people.search.label")}
              placeholder={t("people.search.placeholder")}
              maxLength={SEARCH_MAX_LENGTH}
            />
            {/* By name, People shows without its custom field columns and says so. */}
            {!listed && !customSort && customFields.error && (
              <p role="alert" className="flex items-center gap-2 text-sm text-muted-foreground">
                {t("people.error.customFields")}
                <Button variant="link" size="sm" onClick={() => void customFields.refetch()}>
                  {t("people.error.retry")}
                </Button>
              </p>
            )}
          </>
        }
        notice={list.error ? errorNotice() : undefined}
        emptyState={
          search.after ? (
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
          employeeIds={selected.map(({ id }) => id)}
          open
          onOpenChange={setChangingTerms}
          onChanged={() => setSelectedIds(new Set())}
        />
      )}
      <InviteDialog
        people={selected}
        open={inviting}
        onOpenChange={setInviting}
        onInvited={() => setSelectedIds(new Set())}
      />
    </>
  );

  function errorNotice() {
    return (
      <TableState
        isError
        icon={WarningCircle}
        title={t("people.error.title")}
        detail={t("people.error.detail")}
        action={
          <Button
            variant="outline"
            size="sm"
            // Only what failed: the list waits for the fields its custom sort needs.
            onClick={() => void (error ? refetch() : customFields.refetch())}
          >
            {t("people.error.retry")}
          </Button>
        }
      />
    );
  }
}
