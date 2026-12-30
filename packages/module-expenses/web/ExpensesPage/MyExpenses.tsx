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
import { stillPicked, useExpenseRows } from "../listRows";
import { WarningChips } from "../WarningChips";

import { ClaimDialog } from "./ClaimDialog";
import { NewExpenseMenu } from "./NewExpenseMenu";

/** The statuses listed under Not claimed, which can be claimed. */
const CLAIMABLE: ExpenseStatus[] = ["NOT_CLAIMED", "REJECTED"];

type Props = {
  /** False for someone acting for the person, who can't add an expense or see one never claimed. */
  canRecord: boolean;
};

/** The person's expenses, the ones still to claim first; picking some offers to claim them together. */
export function MyExpenses({ canRecord }: Props) {
  const navigate = useNavigate();
  const [ticked, setTicked] = useState<string[]>([]);
  // As picked when the dialog opened: claiming them takes them out of the pick.
  const [claiming, setClaiming] = useState<{ expenseIds: string[]; total: string } | null>(null);
  const { rows, onRowsShown, notice } = useExpenseRows(ticked);
  const picked = stillPicked(ticked, rows, canClaim);
  const pickedIds = picked.map(({ id }) => id);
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
            empty: t(canRecord ? "expenses.emptyNotClaimed" : "expenses.emptyToShow"),
          },
          { name: t("expenses.view.all") },
        ]}
        empty={t(canRecord ? "expenses.empty" : "expenses.emptyToShow")}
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
          ids: pickedIds,
          onChange: setTicked,
          canSelect: (id) => canClaim(rows.get(id)),
        }}
        bulkActions={
          <>
            <span className="text-sm font-medium tabular-nums">{total}</span>
            <Button size="sm" onClick={() => setClaiming({ expenseIds: pickedIds, total })}>
              {t("expenses.claim")}
            </Button>
          </>
        }
      />
      {claiming && (
        <ClaimDialog
          {...claiming}
          onClose={() => setClaiming(null)}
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
