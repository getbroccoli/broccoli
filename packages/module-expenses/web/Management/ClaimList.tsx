import { PersonLine } from "@getbroccoli/web-sdk/people";
import { useQuery, useTablePages } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { useNavigate } from "@getbroccoli/web-sdk/router";
import { Button, DataTable, type DataTableColumn } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { ExpenseClaimsDocument, type ExpenseClaimPartsFragment } from "../__generated__/graphql";
import { claimColumn, ClaimLink } from "../ExpensePage/ClaimLink";
import { claimTitle, submittedDay } from "../expenseText";
import { t } from "../i18n";
import type { ClaimFilterSearch, ManagementSearch } from "../managementSearch";
import { ClaimStatusPill } from "../ClaimStatusPill";
import { paidSummary } from "../payText";
import { claimCountLabel, cursorPager, loadFailedNotice } from "../tableNotes";
import { useFirstPageWhenEmpty } from "../useFirstPageWhenEmpty";

import { claimQueryOf } from "./claimFilters";
import { ClaimEmpty } from "./ClaimEmpty";
import { ClaimExportMenu } from "./ClaimExportMenu";
import { ClaimToolbar } from "./ClaimToolbar";
import { type PayPerson, personName, usePayPeople } from "./payPeople";
import { PhoneName } from "./PhoneName";
import { UndoPaidDialog } from "./UndoPaidDialog";
import { useClaimExports } from "./useClaimExports";

type Row = ExpenseClaimPartsFragment;
type View = "all" | "paid";

const SORT = { key: "submitted", direction: "desc" } as const;

/** Every claim, or the paid ones, with Undo paid for a payment from the last 30 days. */
export function ClaimList({
  view,
  search,
  toPayCount,
  onView,
  onSearch,
  onAfter,
}: {
  view: View;
  search: ManagementSearch;
  toPayCount: string | undefined;
  onView: (next: "to_pay" | "all" | "paid") => void;
  onSearch: (filters: ClaimFilterSearch) => void;
  onAfter: (after: string | undefined) => void;
}) {
  const navigate = useNavigate();
  const query = useQuery(ExpenseClaimsDocument, {
    variables: { ...claimQueryOf(search, view), after: search.after },
  });
  const { loading, error, refetch } = query;
  const { connection, more } = useTablePages(
    query,
    (data) => data.expenseClaims,
    (row) => row.id,
  );
  const rows = connection?.edges.map(({ node }) => node);
  useFirstPageWhenEmpty(rows, search.after);
  const { people, namesNotice } = usePayPeople((rows ?? []).map((row) => row.employeeId));
  const pager = cursorPager(connection?.pageInfo, search.after, onAfter);
  const [undoing, setUndoing] = useState<Row | null>(null);
  const { menuItems, panel } = useClaimExports(search, view);

  return (
    <>
      <DataTable
        tableId={view === "paid" ? "expenses-paid" : "expenses-all-claims"}
        columns={columns(people, setUndoing)}
        rows={rows}
        getRowId={({ id }) => id}
        sort={SORT}
        onSortChange={() => undefined}
        isLoading={loading}
        toolbar={(actions) => (
          <ClaimToolbar
            search={search}
            view={view}
            toPayCount={toPayCount}
            onView={onView}
            onSearch={onSearch}
            actions={actions}
          />
        )}
        toolbarEnd={<ClaimExportMenu search={search} view={view} otherFormats={menuItems} />}
        onRowClick={(row) =>
          void navigate({ to: "/expenses/claims/$claimId", params: { claimId: row.id } })
        }
        emptyState={
          <ClaimEmpty
            search={search}
            idle={t("management.emptyClaims")}
            onClear={() => onSearch({})}
          />
        }
        notice={loadFailedNotice(error, refetch) ?? namesNotice}
        summary={claimCountLabel(rows, pager)}
        scrollKey={JSON.stringify(query.variables)}
        more={search.after ? undefined : more}
        pager={search.after ? pager : undefined}
      />
      {panel}
      {undoing && (
        <UndoPaidDialog
          claimId={undoing.id}
          title={claimTitle(undoing)}
          employeeName={personName(people.get(undoing.employeeId))}
          onClose={() => setUndoing(null)}
        />
      )}
    </>
  );
}

function columns(people: Map<string, PayPerson>, undo: (row: Row) => void): DataTableColumn<Row>[] {
  return [
    {
      ...claimColumn(),
      cell: (row) => (
        <div className="flex flex-col items-start">
          <ClaimLink claim={row} inRow />
          <PhoneName person={people.get(row.employeeId)} />
        </div>
      ),
    },
    {
      id: "employee",
      header: t("management.column.employee"),
      className: "max-sm:hidden",
      cell: (row) => <PersonLine person={people.get(row.employeeId)} />,
    },
    {
      id: "submitted",
      header: t("expenses.column.submitted"),
      className: "max-sm:hidden",
      cell: (row) => submittedDay(row.submittedAt),
    },
    {
      id: "status",
      header: t("expenses.column.status"),
      cell: (row) => <ClaimStatusPill status={row.status} />,
    },
    {
      id: "paid",
      header: t("management.column.paid"),
      className: "max-sm:hidden",
      cell: (row) => (
        <span className="flex items-center gap-2">
          {row.paidOn && row.paymentMethod
            ? paidSummary(row.paidOn, row.paymentMethod, row.paymentReference)
            : null}
          {row.canUndoFromList && (
            <Button
              type="button"
              variant="link"
              className="h-auto p-0"
              onClick={(event) => {
                event.stopPropagation();
                undo(row);
              }}
            >
              {t("management.undo")}
            </Button>
          )}
        </span>
      ),
    },
    {
      id: "total",
      header: t("expenses.column.total"),
      className: "text-right tabular-nums",
      cell: (row) => formatMoneyValue(row.total),
    },
  ];
}
