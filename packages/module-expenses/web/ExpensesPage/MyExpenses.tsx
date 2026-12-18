import { useQuery } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue, weekdayDay } from "@getbroccoli/web-sdk/format";
import { Link, useNavigate } from "@getbroccoli/web-sdk/router";
import {
  BulkBar,
  Button,
  DataTable,
  type DataTableColumn,
  TableState,
  TableViews,
} from "@getbroccoli/web-sdk/ui";
import { Plus, Receipt } from "@phosphor-icons/react";
import { useState } from "react";

import {
  type ExpenseRowPartsFragment,
  type ExpenseStatus,
  MyExpensesDocument,
} from "../__generated__/graphql";
import {
  categoryText,
  claimTitle,
  emptyExpensesText,
  expenseName,
  selectedTotal,
} from "../expenseText";
import { t } from "../i18n";
import { ExpenseStatusPill } from "../ExpenseStatusPill";

import { ClaimDialog } from "./ClaimDialog";

type Row = ExpenseRowPartsFragment;

// shortcut: the first 200 expenses only; add the table pager when someone keeps more.
const PAGE = 200;

const SORT = { key: "date", direction: "desc" } as const;

/** The statuses listed under Not claimed yet, which can be claimed. */
const CLAIMABLE: ExpenseStatus[] = ["NOT_CLAIMED", "REJECTED"];

const COLUMNS: DataTableColumn<Row>[] = [
  {
    id: "expense",
    header: t("expenses.column.expense"),
    cell: (row) => (
      <Link
        to="/expenses/$expenseId"
        params={{ expenseId: row.id }}
        className="font-medium hover:underline"
        onClick={(event) => event.stopPropagation()}
      >
        {expenseName({ merchant: row.merchant, miles: row.mileage?.miles ?? null })}
      </Link>
    ),
  },
  { id: "date", header: t("expenses.column.date"), cell: (row) => weekdayDay(row.spendDate) },
  { id: "category", header: t("expenses.column.category"), cell: (row) => categoryText(row.lines) },
  {
    id: "claim",
    header: t("expenses.column.claim"),
    cell: (row) => {
      const claim = row.claim ?? row.rejectedFromClaim;
      return claim ? claimTitle(claim) : "";
    },
  },
  {
    id: "status",
    header: t("expenses.column.status"),
    cell: (row) => <ExpenseStatusPill {...row} />,
  },
  {
    id: "total",
    header: t("expenses.column.total"),
    cell: (row) => formatMoneyValue(row.total),
    className: "text-right tabular-nums",
  },
];

/**
 * The person's expenses, not-claimed and rejected ones first; picking some offers to claim them
 * together.
 */
export function MyExpenses({ showAll }: { showAll: boolean }) {
  const navigate = useNavigate();
  const notClaimed = useQuery(MyExpensesDocument, {
    variables: { statuses: CLAIMABLE, first: PAGE },
  });
  const all = useQuery(MyExpensesDocument, {
    variables: { first: PAGE },
    skip: !showAll,
  });
  // Tells "nothing yet" from "every expense is claimed" when none waits.
  const anyExpense = useQuery(MyExpensesDocument, { variables: { first: 1 }, skip: showAll });
  const shown = showAll ? all : notClaimed;
  const rows = shown.data?.myExpenses.edges.map(({ node }) => node);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [claiming, setClaiming] = useState(false);
  const picked = (rows ?? []).filter(({ id }) => selectedIds.has(id));
  const total = selectedTotal(picked, selectedIds);
  const notClaimedCount = notClaimed.data?.myExpenses.edges.length ?? 0;

  return (
    <>
      <DataTable
        columns={COLUMNS}
        rows={rows}
        getRowId={({ id }) => id}
        sort={SORT}
        onSortChange={() => undefined}
        isLoading={shown.loading}
        onRowClick={(row) =>
          void navigate({ to: "/expenses/$expenseId", params: { expenseId: row.id } })
        }
        emptyState={
          <TableState
            icon={Receipt}
            title={emptyExpensesText({
              showAll,
              hasExpenses: (anyExpense.data?.myExpenses.edges.length ?? 0) > 0,
            })}
          />
        }
        notice={
          shown.error && (
            <p className="text-sm text-muted-foreground">
              {t("expenses.loadFailed")}{" "}
              <Button variant="link" onClick={() => void shown.refetch()}>
                {t("expenses.retry")}
              </Button>
            </p>
          )
        }
        toolbar={
          <TableViews
            views={[
              {
                slug: "not-claimed",
                name: t("expenses.view.notClaimed", { count: String(notClaimedCount) }),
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
        toolbarEnd={
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              nativeButton={false}
              render={<Link to="/expenses/mileage/new" />}
            >
              {t("expenses.enterMiles")}
            </Button>
            <Button size="sm" nativeButton={false} render={<Link to="/expenses/new" />}>
              <Plus aria-hidden />
              {t("expenses.new")}
            </Button>
          </div>
        }
        summary={
          rows &&
          (rows.length === 1
            ? t("expenses.countOne")
            : t("expenses.count", { count: String(rows.length) }))
        }
        selection={{
          selectedIds,
          onChange: setSelectedIds,
          rowLabel: (row) =>
            expenseName({ merchant: row.merchant, miles: row.mileage?.miles ?? null }),
          canSelect: ({ status }) => CLAIMABLE.includes(status),
        }}
        bulkBar={
          <BulkBar
            count={picked.length}
            onClear={() => setSelectedIds(new Set())}
            actions={
              <>
                {total && (
                  <span className="text-[12.5px] text-muted-foreground tabular-nums">
                    {formatMoneyValue(total)}
                  </span>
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
