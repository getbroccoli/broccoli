import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { Money } from "@getbroccoli/sdk/money";

import { expenseRepository, receiptScanRepository, type StoredExpense } from "../db";

/** The one currency a claim's expenses share. INVALID_INPUT when they differ. */
export function claimCurrency([first, ...rest]: readonly StoredExpense[]): string | undefined {
  if (rest.some(({ totalCurrency }) => totalCurrency !== first?.totalCurrency)) {
    const message = "These expenses are in different currencies. Claim each currency on its own.";
    throw new ApplicationError("INVALID_INPUT", message, [
      { field: "expenseIds", code: "currencies_differ" },
    ]);
  }
  return first?.totalCurrency;
}

/** What the claim pays: its lines, less what limits cut. INVALID_INPUT when currencies differ. */
export async function claimTotal(
  tx: Tx,
  expenses: readonly StoredExpense[],
  pays: ReadonlyMap<string, bigint>,
): Promise<Money> {
  const currency = claimCurrency(expenses)!;
  const lines = await expenseRepository(tx).linesOf(expenses.map(({ id }) => id));
  return {
    minor: lines.reduce((sum, line) => sum + (pays.get(line.id) ?? line.amountMinor), 0n),
    currency,
  };
}

/** A claim needs a merchant, date, total and category, and no reading still in progress. */
export async function assertClaimReady(tx: Tx, expenses: readonly StoredExpense[]): Promise<void> {
  const ids = expenses.map(({ id }) => id);
  const lines = Map.groupBy(await expenseRepository(tx).linesOf(ids), ({ expenseId }) => expenseId);
  const pending = await receiptScanRepository(tx).pendingIds(ids);
  for (const expense of expenses) {
    if (pending.has(expense.id)) {
      throw new ApplicationError("CONFLICT", "A receipt is still being read.");
    }
    if (expense.spendDate === null || expense.totalMinor === null) {
      throw invalidInput([{ field: "expenseIds", code: "required" }]);
    }
    if (expense.kind === "receipt" && expense.merchant === null) {
      throw invalidInput([{ field: "merchant", code: "required" }]);
    }
    const uncategorised =
      expense.kind === "receipt" &&
      (lines.get(expense.id) ?? []).some((line) => line.categoryId === null);
    if (uncategorised) throw invalidInput([{ field: "lines", code: "required" }]);
  }
}
