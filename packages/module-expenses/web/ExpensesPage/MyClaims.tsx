import { useQuery } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { Link, useNavigate } from "@getbroccoli/web-sdk/router";
import { Button, DataTable, type DataTableColumn, TableState } from "@getbroccoli/web-sdk/ui";
import { Receipt } from "@phosphor-icons/react";

import { type ExpenseClaimPartsFragment, MyExpenseClaimsDocument } from "../__generated__/graphql";
import { claimTitle, submittedDay } from "../expenseText";
import { t } from "../i18n";
import { ClaimStatusPill } from "../ClaimStatusPill";

type Row = ExpenseClaimPartsFragment;

// shortcut: the first 200 claims only; add the table pager when someone sends more.
const PAGE = 200;

const SORT = { key: "submitted", direction: "desc" } as const;

const COLUMNS: DataTableColumn<Row>[] = [
  {
    id: "claim",
    header: t("expenses.column.claim"),
    cell: (row) => (
      <Link
        to="/expenses/claims/$claimId"
        params={{ claimId: row.id }}
        className="font-medium hover:underline"
        onClick={(event) => event.stopPropagation()}
      >
        {claimTitle(row)}
      </Link>
    ),
  },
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
      notice={
        error && (
          <p className="text-sm text-muted-foreground">
            {t("expenses.loadFailed")}{" "}
            <Button variant="link" onClick={() => void refetch()}>
              {t("expenses.retry")}
            </Button>
          </p>
        )
      }
      summary={
        rows &&
        (rows.length === 1
          ? t("expenses.claimCountOne")
          : t("expenses.claimCount", { count: String(rows.length) }))
      }
    />
  );
}
