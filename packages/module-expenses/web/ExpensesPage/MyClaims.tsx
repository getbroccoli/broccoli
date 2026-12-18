import { useQuery } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { useNavigate } from "@getbroccoli/web-sdk/router";
import { DataTable, type DataTableColumn, TableState } from "@getbroccoli/web-sdk/ui";
import { Receipt } from "@phosphor-icons/react";

import { type ExpenseClaimPartsFragment, MyExpenseClaimsDocument } from "../__generated__/graphql";
import { claimColumn } from "../ExpensePage/ClaimLink";
import { submittedDay } from "../expenseText";
import { t } from "../i18n";
import { countLabel, loadFailedNotice } from "../tableNotes";
import { ClaimStatusPill } from "../ClaimStatusPill";

type Row = ExpenseClaimPartsFragment;

// shortcut: the first 200 claims only; add the table pager when someone sends more.
const PAGE = 200;

const SORT = { key: "submitted", direction: "desc" } as const;

const COLUMNS: DataTableColumn<Row>[] = [
  claimColumn(),
  {
    id: "expenses",
    header: t("expenses.column.expenses"),
    cell: (row) => row.expenses.length,
    // Hidden on a phone, so the status fits; the claim's page lists its expenses.
    className: "text-right tabular-nums max-sm:hidden",
  },
  {
    id: "submitted",
    header: t("expenses.column.submitted"),
    cell: (row) => submittedDay(row.submittedAt),
  },
  {
    id: "status",
    header: t("expenses.column.status"),
    cell: (row) => <ClaimStatusPill status={row.status} />,
  },
  {
    id: "total",
    header: t("expenses.column.total"),
    cell: (row) => formatMoneyValue(row.total),
    className: "text-right tabular-nums",
  },
];

/** The claims the person sent, newest first; each opens its page. */
export function MyClaims() {
  const navigate = useNavigate();
  const { data, loading, error, refetch } = useQuery(MyExpenseClaimsDocument, {
    variables: { first: PAGE },
  });
  const rows = data?.myExpenseClaims.edges.map(({ node }) => node);

  return (
    <DataTable
      columns={COLUMNS}
      rows={rows}
      getRowId={({ id }) => id}
      sort={SORT}
      onSortChange={() => undefined}
      isLoading={loading}
      onRowClick={(row) =>
        void navigate({ to: "/expenses/claims/$claimId", params: { claimId: row.id } })
      }
      emptyState={<TableState icon={Receipt} title={t("expenses.claimsEmpty")} />}
      notice={loadFailedNotice(error, refetch)}
      summary={countLabel(rows, t("expenses.claimCountOne"), (count) =>
        t("expenses.claimCount", { count }),
      )}
    />
  );
}
