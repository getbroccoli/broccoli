import { useQuery } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { Link, useNavigate } from "@getbroccoli/web-sdk/router";
import { DataTable, type DataTableColumn } from "@getbroccoli/web-sdk/ui";

import { ClaimedExpensesDocument, type ExpenseRowPartsFragment } from "../__generated__/graphql";
import { claimTitle, expenseCategories, expenseDay, expenseName } from "../expenseText";
import { t } from "../i18n";
import { countLabel, loadFailedNotice } from "../tableNotes";
import { ExpenseStatusPill } from "../ExpenseStatusPill";

import { PersonLine } from "./PersonLine";
import { type PayPerson, usePayPeople } from "./payPeople";

type Row = ExpenseRowPartsFragment;

// shortcut: the first 200 claimed expenses; add the pager when a company has more.
const PAGE = 200;
const SORT = { key: "date", direction: "desc" } as const;
const CLAIMED = ["SUBMITTED", "APPROVED", "REJECTED"] as const;

/** Every claimed expense, newest spend first. */
export function ClaimedExpenses() {
  const navigate = useNavigate();
  const { data, loading, error, refetch } = useQuery(ClaimedExpensesDocument, {
    variables: { statuses: [...CLAIMED], first: PAGE },
  });
  const rows = data?.expenses.edges.map(({ node }) => node);
  const { people } = usePayPeople((rows ?? []).map((row) => row.employeeId));

  return (
    <DataTable
      tableId="expenses-all-expenses"
      columns={columns(people)}
      rows={rows}
      getRowId={({ id }) => id}
      sort={SORT}
      onSortChange={() => undefined}
      isLoading={loading}
      onRowClick={(row) =>
        void navigate({ to: "/expenses/$expenseId", params: { expenseId: row.id } })
      }
      emptyState={t("management.emptyExpenses")}
      notice={loadFailedNotice(error, refetch)}
      summary={countLabel(rows, t("expenses.countOne"), (count) => t("expenses.count", { count }))}
    />
  );
}

function columns(people: Map<string, PayPerson>): DataTableColumn<Row>[] {
  return [
    {
      id: "expense",
      header: t("expenses.column.expense"),
      // A pinned name can cover the rejection reason on narrow screens.
      className: "min-w-32 whitespace-normal max-lg:left-auto max-lg:shadow-none",
      cell: (row) => (
        <Link
          to="/expenses/$expenseId"
          params={{ expenseId: row.id }}
          className="font-medium hover:underline"
          onClick={(event) => event.stopPropagation()}
        >
          {expenseName({ ...row, miles: row.mileage?.miles ?? null })}
        </Link>
      ),
    },
    {
      id: "employee",
      header: t("management.column.employee"),
      className: "max-sm:hidden",
      cell: (row) => <PersonLine person={people.get(row.employeeId)} />,
    },
    {
      id: "date",
      header: t("expenses.column.date"),
      className: "max-sm:hidden",
      cell: (row) => expenseDay(row.spendDate, row.createdAt),
    },
    {
      id: "category",
      header: t("expenses.column.category"),
      className: "max-sm:hidden",
      cell: (row) => expenseCategories(row),
    },
    {
      id: "claim",
      header: t("expenses.column.claim"),
      className: "max-sm:hidden",
      cell: (row) => {
        const claim = row.claim ?? row.rejectedFromClaim;
        if (!claim) return null;
        return (
          <Link
            to="/expenses/claims/$claimId"
            params={{ claimId: claim.id }}
            className="hover:underline"
            onClick={(event) => event.stopPropagation()}
          >
            {claimTitle(claim)}
          </Link>
        );
      },
    },
    {
      id: "status",
      header: t("expenses.column.status"),
      cell: (row) => (
        <ExpenseStatusPill status={row.status} decisionComment={row.decisionComment} inList />
      ),
    },
    {
      id: "total",
      header: t("expenses.column.total"),
      className: "text-right tabular-nums",
      cell: (row) => (row.total ? formatMoneyValue(row.total) : ""),
    },
  ];
}
