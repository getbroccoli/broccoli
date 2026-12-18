import { useQuery } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { useNavigate } from "@getbroccoli/web-sdk/router";
import { Button, DataTable, type DataTableColumn } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { ExpenseClaimsDocument, type ExpenseClaimPartsFragment } from "../__generated__/graphql";
import { claimColumn } from "../ExpensePage/ClaimLink";
import { claimTitle, submittedDay } from "../expenseText";
import { t } from "../i18n";
import type { ManagementSearch } from "../managementSearch";
import { ClaimStatusPill } from "../ClaimStatusPill";
import { paidSummary } from "../payText";
import { countLabel, loadFailedNotice } from "../tableNotes";

import { claimQueryOf } from "./claimFilters";
import { ClaimEmpty } from "./ClaimEmpty";
import { ClaimExportMenu } from "./ClaimExportMenu";
import { ClaimToolbar } from "./ClaimToolbar";
import { PersonLine } from "./PersonLine";
import { personName, usePayPeople } from "./payPeople";
import { UndoPaidDialog } from "./UndoPaidDialog";

type Row = ExpenseClaimPartsFragment;
type View = "all" | "paid";

// shortcut: claimQueryOf asks for the first 200 claims; add the table pager when a company has more.
const SORT = { key: "submitted", direction: "desc" } as const;

/** Every claim, or the paid ones, with Undo paid for a payment from the last 30 days. */
export function ClaimList({
  view,
  search,
  toPayCount,
  onView,
  onSearch,
}: {
  view: View;
  search: ManagementSearch;
  toPayCount: number | undefined;
  onView: (next: "to_pay" | "all" | "paid") => void;
  onSearch: (filters: Omit<ManagementSearch, "tab" | "view">) => void;
}) {
  const navigate = useNavigate();
  const { data, loading, error, refetch } = useQuery(ExpenseClaimsDocument, {
    variables: claimQueryOf(search, view),
  });
  const rows = data?.expenseClaims.edges.map(({ node }) => node);
  const { people } = usePayPeople((rows ?? []).map((row) => row.employeeId));
  const [undoing, setUndoing] = useState<Row | null>(null);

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
        toolbarEnd={<ClaimExportMenu search={search} view={view} />}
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
        notice={loadFailedNotice(error, refetch)}
        summary={countLabel(rows, t("management.claimsCountOne"), (count) =>
          t("management.claimsCount", { count }),
        )}
      />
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

function columns(
  people: Map<
    string,
    {
      id: string;
      firstName: string;
      lastName: string;
      avatarUrl: string | null;
      bank: string | null;
    }
  >,
  undo: (row: Row) => void,
): DataTableColumn<Row>[] {
  return [
    claimColumn(),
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
