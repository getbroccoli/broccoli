import { PersonLine } from "@getbroccoli/web-sdk/people";
import { useQuery, useTablePages } from "@getbroccoli/web-sdk/data";
import { Link, useNavigate } from "@getbroccoli/web-sdk/router";
import { DataTable, type DataTableColumn } from "@getbroccoli/web-sdk/ui";

import { ClaimedExpensesDocument, type ExpenseRowPartsFragment } from "../__generated__/graphql";
import { claimTitle, expenseCategories, expenseDay, expenseName } from "../expenseText";
import { t } from "../i18n";
import { countLabel, cursorPager, loadFailedNotice } from "../tableNotes";
import { ExpenseStatusPill } from "../ExpenseStatusPill";
import { PaidAmount } from "../PaidAmount";
import { useFirstPageWhenEmpty } from "../useFirstPageWhenEmpty";

import { type PayPerson, usePayPeople } from "./payPeople";
import { PhoneName } from "./PhoneName";

type Row = ExpenseRowPartsFragment;

type Props = {
  after: string | undefined;
  onAfter: (after: string | undefined) => void;
};

const PAGE = 200;
const SORT = { key: "date", direction: "desc" } as const;
const CLAIMED = ["SUBMITTED", "APPROVED", "REJECTED"] as const;

/** Every claimed expense, newest spend first. */
export function ClaimedExpenses({ after, onAfter }: Props) {
  const navigate = useNavigate();
  const query = useQuery(ClaimedExpensesDocument, {
    variables: { statuses: [...CLAIMED], first: PAGE, after },
  });
  const { loading, error, refetch } = query;
  const { connection, more } = useTablePages(
    query,
    (data) => data.expenses,
    (row) => row.id,
  );
  const rows = connection?.edges.map(({ node }) => node);
  useFirstPageWhenEmpty(rows, after);
  const { people, namesNotice } = usePayPeople((rows ?? []).map((row) => row.employeeId));

  const pager = cursorPager(connection?.pageInfo, after, onAfter);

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
      notice={loadFailedNotice(error, refetch) ?? namesNotice}
      summary={countLabel(
        rows,
        t("expenses.countOne"),
        (count) => t("expenses.count", { count }),
        pager,
      )}
      more={after ? undefined : more}
      pager={after ? pager : undefined}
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
        <div className="flex flex-col items-start gap-1">
          <Link
            to="/expenses/$expenseId"
            params={{ expenseId: row.id }}
            className="font-medium wrap-anywhere hover:underline"
            onClick={(event) => event.stopPropagation()}
          >
            {expenseName(row)}
          </Link>
          <PhoneName person={people.get(row.employeeId)} />
          <div className="sm:hidden">{statusPill(row)}</div>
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
      className: "min-w-32 whitespace-normal max-sm:hidden",
      cell: (row) => {
        const claim = row.claim ?? row.rejectedFromClaim;
        if (!claim) return null;
        return (
          <Link
            to="/expenses/claims/$claimId"
            params={{ claimId: claim.id }}
            className="wrap-anywhere hover:underline"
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
      // On a phone it stands under the name, so the total fits.
      className: "max-sm:hidden",
      cell: statusPill,
    },
    {
      id: "total",
      header: t("expenses.column.total"),
      className: "text-right tabular-nums",
      cell: (row) => <PaidAmount expense={row} />,
    },
  ];
}

function statusPill(row: Row) {
  return <ExpenseStatusPill status={row.status} decisionComment={row.decisionComment} inList />;
}
