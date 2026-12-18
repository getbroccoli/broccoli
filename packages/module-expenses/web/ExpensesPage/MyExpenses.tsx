import { useQuery } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue, weekdayDay } from "@getbroccoli/web-sdk/format";
import { Link, useNavigate } from "@getbroccoli/web-sdk/router";
import {
  BulkBar,
  Button,
  DataTable,
  type DataTableColumn,
  StatusPill,
  TableViews,
} from "@getbroccoli/web-sdk/ui";
import { Plus } from "@phosphor-icons/react";
import { useState } from "react";

import { type ExpenseRowPartsFragment, MyExpensesDocument } from "../__generated__/graphql";
import { categoryText, claimTitle, emptyExpensesText, selectedTotal } from "../expenseText";
import { t } from "../i18n";

import { ClaimDialog } from "./ClaimDialog";

type Row = ExpenseRowPartsFragment;

// shortcut: the first 200 expenses only; add the table pager when someone keeps more.
const PAGE = 200;

const SORT = { key: "date", direction: "desc" } as const;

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
        {row.merchant}
      </Link>
    ),
  },
  { id: "date", header: t("expenses.column.date"), cell: (row) => weekdayDay(row.spendDate) },
  { id: "category", header: t("expenses.column.category"), cell: (row) => categoryText(row.lines) },
  {
    id: "claim",
    header: t("expenses.column.claim"),
    cell: (row) => (row.claim ? claimTitle(row.claim) : ""),
  },
  {
    id: "status",
    header: t("expenses.column.status"),
    cell: (row) => (
      <StatusPill tone={row.status === "SUBMITTED" ? "PENDING" : "NEUTRAL"}>
        {t(`expenses.status.${row.status}`)}
      </StatusPill>
    ),
  },
  {
    id: "total",
    header: t("expenses.column.total"),
    cell: (row) => formatMoneyValue(row.total),
    className: "text-right tabular-nums",
  },
];

/** The person's expenses, not-claimed ones first; picking some offers to claim them together. */
export function MyExpenses({ showAll }: { showAll: boolean }) {
  const navigate = useNavigate();
  const notClaimed = useQuery(MyExpensesDocument, {
    variables: { status: "NOT_CLAIMED", first: PAGE },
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
        emptyState={emptyExpensesText({
          showAll,
          hasExpenses: (anyExpense.data?.myExpenses.edges.length ?? 0) > 0,
        })}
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
          <Button size="sm" nativeButton={false} render={<Link to="/expenses/new" />}>
            <Plus aria-hidden />
            {t("expenses.new")}
          </Button>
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
          rowLabel: ({ merchant }) => merchant,
          canSelect: ({ status }) => status === "NOT_CLAIMED",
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
