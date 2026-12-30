import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { AppRecordList } from "@getbroccoli/web-sdk/records";
import { useNavigate } from "@getbroccoli/web-sdk/router";
import { Button, StatusPill } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import type { ExpenseRowPartsFragment, ExpenseStatus } from "../__generated__/graphql";
import { ExpenseStatusPill } from "../ExpenseStatusPill";
import { expenseName, subtotalsText } from "../expenseText";
import { t } from "../i18n";
import { openedFrom } from "../listOrigin";
import { useExpenseRows } from "../listRows";
import { WarningChips } from "../WarningChips";

import { ClaimDialog } from "./ClaimDialog";
import { NewExpenseMenu } from "./NewExpenseMenu";

/** The statuses listed under Not claimed, which can be claimed. */
const CLAIMABLE: ExpenseStatus[] = ["NOT_CLAIMED", "REJECTED"];

type Props = {
  /** The view the address names; none opens Not claimed. */
  view: unknown;
  canRecord: boolean;
};

/** The person's expenses, the ones still to claim first; picking some offers to claim them together. */
export function MyExpenses({ view, canRecord }: Props) {
  const navigate = useNavigate();
  const [ticked, setTicked] = useState<string[]>([]);
  const [claiming, setClaiming] = useState(false);
  const { rows, onRowsShown, notice } = useExpenseRows(ticked);
  const picked = ticked.flatMap((id) => rows.get(id) ?? []);
  const total = subtotalsText(picked.flatMap((row) => row.total ?? []));

  return (
    <>
      {notice}
      <AppRecordList
        list={{ moduleId: "expenses", path: "/expenses" }}
        recordType="expenses.Expense"
        filter={[{ field: "employee", isMe: true }]}
        columns={["expense", "date", "category", "claim", "status", "total"]}
        optionalColumns={["kind", "created"]}
        toolbar
        views={[
          {
            name: t("expenses.view.notClaimed"),
            filter: [{ field: "status", in: CLAIMABLE.map((status) => status.toLowerCase()) }],
          },
          { name: t("expenses.view.all") },
        ]}
        empty={emptyText(view, canRecord)}
        hrefOf={(id) => `/expenses/${id}`}
        onOpen={(expenseId) =>
          void navigate({
            to: "/expenses/$expenseId",
            params: { expenseId },
            state: openedFrom({ expensesList: "expenses" }),
          })
        }
        onRowsShown={onRowsShown}
        cells={{
          expense: (id) => nameCell(rows.get(id)),
          status: (id) => statusCell(rows.get(id)),
          // A journey's stored total may be older than the rates it is claimed at.
          total: (id) => {
            const expense = rows.get(id);
            return expense?.total && formatMoneyValue(expense.total);
          },
        }}
        actions={canRecord && <NewExpenseMenu />}
        selection={{
          ids: ticked,
          onChange: setTicked,
          canSelect: (id) => canClaim(rows.get(id)),
        }}
        bulkActions={
          <>
            <span className="text-[12.5px] text-muted-foreground tabular-nums">{total}</span>
            <Button size="sm" onClick={() => setClaiming(true)}>
              {t("expenses.claim")}
            </Button>
          </>
        }
      />
      {claiming && total && (
        <ClaimDialog
          expenseIds={picked.map(({ id }) => id)}
          total={total}
          onClose={() => setClaiming(false)}
          onClaimed={() => setTicked([])}
        />
      )}
    </>
  );
}

function nameCell(row: ExpenseRowPartsFragment | undefined) {
  return (
    row && (
      <div className="flex max-w-full min-w-0 flex-col items-start gap-1">
        <span className="font-medium wrap-anywhere">{expenseName(row)}</span>
        <WarningChips warnings={row.warnings} />
      </div>
    )
  );
}

/** A read receipt without a total says so, as it can't be claimed yet. */
function statusCell(row: ExpenseRowPartsFragment | undefined) {
  if (row?.kind === "RECEIPT" && row.total === null && !row.readingReceipt) {
    return <StatusPill tone="NEUTRAL">{t("newExpense.needsDetails")}</StatusPill>;
  }
  return row && <ExpenseStatusPill {...row} inList />;
}

/** Whether a row can go in a claim: a receipt still being read, or without a total, can't. */
function canClaim(row: ExpenseRowPartsFragment | undefined): boolean {
  return !!row && CLAIMABLE.includes(row.status) && !row.readingReceipt && row.total !== null;
}

/** Someone acting for the person can't add an expense, or see one that was never claimed. */
function emptyText(view: unknown, canRecord: boolean): string {
  if (!canRecord) return t("expenses.emptyToShow");
  return t(view === "all" ? "expenses.empty" : "expenses.emptyNotClaimed");
}
