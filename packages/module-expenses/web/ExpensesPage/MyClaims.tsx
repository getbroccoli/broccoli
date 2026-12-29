import { useQuery, useTablePages } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { useNavigate } from "@getbroccoli/web-sdk/router";
import { DataTable, type DataTableColumn, TableState } from "@getbroccoli/web-sdk/ui";
import { Receipt } from "@phosphor-icons/react";

import { type ExpenseClaimPartsFragment, MyExpenseClaimsDocument } from "../__generated__/graphql";
import { claimWait } from "../claimWait";
import { claimColumn } from "../ExpensePage/ClaimLink";
import { submittedDay } from "../expenseText";
import { t } from "../i18n";
import { type PayPeopleRead, personName, usePayPeople } from "../Management/payPeople";
import { countLabel, cursorPager, loadFailedNotice } from "../tableNotes";
import { ClaimStatusPill } from "../ClaimStatusPill";

type Row = ExpenseClaimPartsFragment;

const PAGE = 200;

const SORT = { key: "submitted", direction: "desc" } as const;

const columns = (holders: PayPeopleRead): DataTableColumn<Row>[] => [
  claimColumn(),
  {
    id: "expenses",
    header: t("expenses.column.expenses"),
    cell: (row) => row.expenses.length,
    // Hidden on a phone, with the submitted day, so the status and total fit; the claim's page has both.
    className: "tabular-nums max-sm:hidden",
  },
  {
    id: "submitted",
    header: t("expenses.column.submitted"),
    cell: (row) => submittedDay(row.submittedAt),
    className: "max-sm:hidden",
  },
  {
    id: "status",
    header: t("expenses.column.status"),
    cell: (row) => (
      <div className="flex flex-col items-start gap-1">
        <ClaimStatusPill status={row.status} />
        <ClaimWait claim={row} holders={holders} phone />
      </div>
    ),
  },
  {
    id: "waitingFor",
    header: t("claim.waitingFor"),
    cell: (row) => <ClaimWait claim={row} holders={holders} />,
    className: "max-sm:hidden",
  },
  {
    id: "total",
    header: t("expenses.column.total"),
    cell: (row) => formatMoneyValue(row.total),
    className: "text-right tabular-nums",
  },
];

type Props = {
  after: string | undefined;
  onAfter: (after: string | undefined) => void;
};

/** The claims the person sent, newest first; each opens its page. */
export function MyClaims({ after, onAfter }: Props) {
  const navigate = useNavigate();
  const query = useQuery(MyExpenseClaimsDocument, {
    variables: { first: PAGE, after },
  });
  const { loading, error, refetch } = query;
  const { connection, more } = useTablePages(
    query,
    (data) => data.myExpenseClaims,
    (row) => row.id,
  );
  const rows = connection?.edges.map(({ node }) => node);
  const pager = cursorPager(connection?.pageInfo, after, onAfter);
  const holders = usePayPeople((rows ?? []).map((row) => row.approvalHolder?.employeeId));

  return (
    <DataTable
      columns={columns(holders)}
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
      summary={countLabel(
        rows,
        t("expenses.claimCountOne"),
        (count) => t("expenses.claimCount", { count }),
        pager,
      )}
      more={after ? undefined : more}
      pager={after ? pager : undefined}
    />
  );
}

function ClaimWait({
  claim,
  holders: { people, namesReady },
  phone = false,
}: {
  claim: Row;
  holders: PayPeopleRead;
  /** Under the status on a phone, where no column heading says what the name means. */
  phone?: boolean;
}) {
  const wait = claimWait(
    claim,
    namesReady ? personName(people.get(claim.approvalHolder?.employeeId ?? "")) : null,
  );
  if (!wait) return null;
  return (
    <div className={phone ? "sm:hidden" : undefined}>
      <span className="block">{phone ? wait.withWho : wait.who}</span>
      <span className="block text-xs text-muted-foreground">{wait.when}</span>
    </div>
  );
}
