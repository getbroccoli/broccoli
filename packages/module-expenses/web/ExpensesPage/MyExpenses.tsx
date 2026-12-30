import { useQuery } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { Link, useNavigate } from "@getbroccoli/web-sdk/router";
import {
  BulkBar,
  Button,
  DataTable,
  type DataTableColumn,
  StatusPill,
  TableState,
  TableViews,
} from "@getbroccoli/web-sdk/ui";
import { Receipt } from "@phosphor-icons/react";
import { useState } from "react";

import {
  type ExpenseRowPartsFragment,
  type WaitingLinesPartsFragment,
  type ExpenseStatus,
  type MyExpensesQuery,
  MyExpensesDocument,
} from "../__generated__/graphql";
import {
  claimTitle,
  emptyExpensesText,
  expenseCategories,
  expenseDay,
  expenseName,
  RECEIPT_POLL_MS,
  subtotalsText,
} from "../expenseText";
import { t } from "../i18n";
import { countLabel, cursorPager, loadFailedNotice } from "../tableNotes";
import { useFirstPageWhenEmpty } from "../useFirstPageWhenEmpty";
import { ExpenseStatusPill } from "../ExpenseStatusPill";

import { WarningChips } from "../WarningChips";

import { ClaimDialog } from "./ClaimDialog";
import { NewExpenseMenu } from "./NewExpenseMenu";

type Row = ExpenseRowPartsFragment & WaitingLinesPartsFragment;

const PAGE = 200;

const SORT = { key: "date", direction: "desc" } as const;

/** The statuses listed under Not claimed yet, which can be claimed. */
const CLAIMABLE: ExpenseStatus[] = ["NOT_CLAIMED", "REJECTED"];

const COLUMNS: DataTableColumn<Row>[] = [
  {
    id: "expense",
    header: t("expenses.column.expense"),
    // Let the name scroll away so it can't cover a rejection reason.
    className: "min-w-32 whitespace-normal max-lg:left-auto max-lg:shadow-none",
    cell: (row) => (
      <div className="flex min-w-0 max-w-full flex-col items-start gap-1">
        <Link
          to="/expenses/$expenseId"
          params={{ expenseId: row.id }}
          className="font-medium wrap-anywhere hover:underline"
          onClick={(event) => event.stopPropagation()}
        >
          {expenseName(row)}
        </Link>
        <WarningChips warnings={row.warnings} />
        <div className="sm:hidden">{statusPill(row)}</div>
      </div>
    ),
  },
  {
    id: "date",
    header: t("expenses.column.date"),
    cell: (row) => expenseDay(row.spendDate, row.createdAt),
    // Hidden on a phone, as the two after it, so the total fits; the expense's page has them.
    className: "max-sm:hidden",
  },
  {
    id: "category",
    header: t("expenses.column.category"),
    cell: (row) => expenseCategories(row),
    className: "max-sm:hidden",
  },
  {
    id: "claim",
    header: t("expenses.column.claim"),
    cell: (row) => {
      const claim = row.claim ?? row.rejectedFromClaim;
      return claim ? claimTitle(claim) : "";
    },
    className: "min-w-32 wrap-anywhere whitespace-normal max-sm:hidden",
  },
  {
    id: "status",
    header: t("expenses.column.status"),
    cell: statusPill,
    // On a phone it stands under the name.
    className: "max-sm:hidden",
  },
  {
    id: "total",
    header: t("expenses.column.total"),
    cell: (row) => (row.total ? formatMoneyValue(row.total) : ""),
    className: "text-right tabular-nums",
  },
];

type Props = {
  showAll: boolean;
  canRecord: boolean;
  after: string | undefined;
  onAfter: (after: string | undefined) => void;
};

/**
 * The person's expenses, not-claimed and rejected ones first; picking some offers to claim them
 * together.
 */
export function MyExpenses({ showAll, canRecord, after, onAfter }: Props) {
  const navigate = useNavigate();
  const [poll, setPoll] = useState(false);
  const notClaimed = useQuery(MyExpensesDocument, {
    variables: { statuses: CLAIMABLE, first: PAGE },
    // The server prices unclaimed journeys again on each read, and a rate edit sends no nudge.
    fetchPolicy: "cache-and-network",
    pollInterval: poll ? RECEIPT_POLL_MS : 0,
  });
  // The query above also counts the Not claimed tab, so any other page is read on its own.
  const otherPage = useQuery(MyExpensesDocument, {
    variables: { statuses: showAll ? undefined : CLAIMABLE, first: PAGE, after },
    // As above.
    fetchPolicy: "cache-and-network",
    skip: !showAll && !after,
    pollInterval: poll ? RECEIPT_POLL_MS : 0,
  });
  const reading = receiptReading(notClaimed.data) || receiptReading(otherPage.data);
  if (reading !== poll) setPoll(reading);
  // Tells "nothing yet" from "every expense is claimed" when none waits.
  const anyExpense = useQuery(MyExpensesDocument, { variables: { first: 1 }, skip: showAll });
  const shown = showAll || after ? otherPage : notClaimed;
  const pager = cursorPager(shown.data?.myExpenses.pageInfo, after, onAfter);
  const rows = shown.data?.myExpenses.edges.map(({ node }) => node);
  useFirstPageWhenEmpty(rows, after);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [claiming, setClaiming] = useState(false);
  const picked = (rows ?? []).filter(({ id }) => selectedIds.has(id));
  const total = subtotalsText(picked.flatMap((row) => row.total ?? []));
  const waiting = notClaimed.data?.myExpenses;
  const notClaimedCount = `${waiting?.edges.length ?? 0}${waiting?.pageInfo.hasNextPage ? "+" : ""}`;

  return (
    <>
      <DataTable
        columns={COLUMNS}
        rows={rows}
        getRowId={({ id }) => id}
        sort={SORT}
        onSortChange={() => undefined}
        isLoading={shown.loading && !rows}
        onRowClick={(row) =>
          void navigate({ to: "/expenses/$expenseId", params: { expenseId: row.id } })
        }
        emptyState={
          <TableState
            icon={Receipt}
            title={emptyExpensesText({
              showAll,
              canRecord,
              hasExpenses: (anyExpense.data?.myExpenses.edges.length ?? 0) > 0,
            })}
          />
        }
        notice={loadFailedNotice(shown.error, () => shown.refetch())}
        toolbar={
          <TableViews
            views={[
              {
                slug: "not-claimed",
                name: t("expenses.view.notClaimed", { count: notClaimedCount }),
              },
              { slug: "all", name: t("expenses.view.all") },
            ]}
            active={showAll ? "all" : "not-claimed"}
            onChange={(slug) => {
              setSelectedIds(new Set());
              void navigate({ to: "/expenses", search: slug === "all" ? { view: "all" } : {} });
            }}
          />
        }
        toolbarEnd={<div className="flex gap-2">{canRecord && <NewExpenseMenu />}</div>}
        summary={countLabel(
          rows,
          t("expenses.countOne"),
          (count) => t("expenses.count", { count }),
          pager,
        )}
        pager={pager}
        selection={{
          selectedIds,
          onChange: setSelectedIds,
          rowLabel: (row) => expenseName(row),
          canSelect: (row) =>
            CLAIMABLE.includes(row.status) && !row.readingReceipt && row.total !== null,
        }}
        bulkBar={
          <BulkBar
            count={picked.length}
            onClear={() => setSelectedIds(new Set())}
            actions={
              <>
                {total && (
                  <span className="text-[12.5px] text-muted-foreground tabular-nums">{total}</span>
                )}
                <Button size="sm" onClick={() => setClaiming(true)}>
                  {t("expenses.claim")}
                </Button>
              </>
            }
          />
        }
      />
      {claiming && total && (
        <ClaimDialog
          expenseIds={picked.map(({ id }) => id)}
          total={total}
          onClose={() => setClaiming(false)}
          onClaimed={() => setSelectedIds(new Set())}
        />
      )}
    </>
  );
}

function statusPill(row: Row) {
  return row.kind === "RECEIPT" && row.total === null && !row.readingReceipt ? (
    <StatusPill tone="NEUTRAL">{t("newExpense.needsDetails")}</StatusPill>
  ) : (
    <ExpenseStatusPill {...row} inList />
  );
}

function receiptReading(data: MyExpensesQuery | undefined): boolean {
  return data?.myExpenses.edges.some(({ node }) => node.readingReceipt) ?? false;
}
