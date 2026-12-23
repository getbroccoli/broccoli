import { useQuery } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { useNavigate } from "@getbroccoli/web-sdk/router";
import { DataTable, type DataTableColumn, TableState } from "@getbroccoli/web-sdk/ui";
import { Receipt } from "@phosphor-icons/react";

import { type ExpenseClaimPartsFragment, MyExpenseClaimsDocument } from "../__generated__/graphql";
import { claimWait } from "../claimWait";
import { claimColumn } from "../ExpensePage/ClaimLink";
import { submittedDay } from "../expenseText";
import { t } from "../i18n";
import { type PayPerson, personName, usePayPeople } from "../Management/payPeople";
import { countLabel, loadFailedNotice } from "../tableNotes";
import { ClaimStatusPill } from "../ClaimStatusPill";

type Row = ExpenseClaimPartsFragment;

// shortcut: the first 200 claims only; add the table pager when someone sends more.
const PAGE = 200;

const SORT = { key: "submitted", direction: "desc" } as const;

const columns = (people: ReadonlyMap<string, PayPerson>): DataTableColumn<Row>[] => [
  claimColumn(),
  {
    id: "expenses",
    header: t("expenses.column.expenses"),
    cell: (row) => row.expenses.length,
    // Hidden on a phone, with the submitted day, so the status and total fit; the claim's page has both.
    className: "text-right tabular-nums max-sm:hidden",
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
        <ClaimWait claim={row} people={people} className="sm:hidden" />
      </div>
    ),
  },
  {
    id: "waitingFor",
    header: t("claim.waitingFor"),
    cell: (row) => <ClaimWait claim={row} people={people} />,
    className: "max-sm:hidden",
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
  const { people } = usePayPeople((rows ?? []).map((row) => row.approvalHolder?.employeeId));

  return (
    <DataTable
      columns={columns(people)}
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

function ClaimWait({
  claim,
  people,
  className,
}: {
  claim: Row;
  people: ReadonlyMap<string, PayPerson>;
  className?: string;
}) {
  const wait = claimWait(claim, personName(people.get(claim.approvalHolder?.employeeId ?? "")));
  if (!wait) return null;
  return (
    <div className={className}>
      <span className="block">{wait.who}</span>
      <span className="block text-xs text-muted-foreground">{wait.when}</span>
    </div>
  );
}
