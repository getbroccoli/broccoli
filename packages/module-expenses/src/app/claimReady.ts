import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { Money } from "@getbroccoli/sdk/money";

import { expenseRepository, receiptScanRepository, type StoredExpense } from "../db";
import { claimCurrency, paysTotal } from "../domain";
import { isClaimable } from "./expenseRecordType";
import { parsedId } from "./payoutShared";

/** Most expenses one claim takes. */
const MAX_CLAIM_EXPENSES = 100;

const NO_SUCH_EXPENSE = "There is no such expense.";

/** A claim the checks or rates refuse, saying why. */
export function refusedClaim(message: string): ApplicationError {
  return new ApplicationError("INVALID_INPUT", message, [
    { field: "expenseIds", code: "checks", message },
  ]);
}

/** The ids of one claim, unique and in the order asked for. INVALID_INPUT for none or too many. */
export function claimedIds(expenseIds: readonly string[]): string[] {
  const ids = [...new Set(expenseIds.map((id) => parsedId(id, NO_SUCH_EXPENSE)))];
  if (ids.length === 0) throw invalidInput([{ field: "expenseIds", code: "required" }]);
  if (ids.length > MAX_CLAIM_EXPENSES) {
    const message = `Claim at most ${MAX_CLAIM_EXPENSES} expenses at a time.`;
    throw new ApplicationError("INVALID_INPUT", message, [
      { field: "expenseIds", code: "too_many", message },
    ]);
  }
  return ids;
}

/** Why these ids cannot be claimed, given the employee's `own` expenses among them; null when they can. */
export function notClaimable(
  ids: readonly string[],
  own: readonly StoredExpense[],
): ApplicationError | null {
  if (own.length !== ids.length) return new ApplicationError("NOT_FOUND", NO_SUCH_EXPENSE);
  return own.every(isClaimable)
    ? null
    : new ApplicationError("CONFLICT", "An expense is already in a claim.");
}

/** What the claim pays: its lines, less what limits cut. INVALID_INPUT when currencies differ. */
export async function claimTotal(
  tx: Tx,
  expenses: readonly StoredExpense[],
  pays: ReadonlyMap<string, bigint>,
): Promise<Money> {
  const currency = claimCurrency(expenses)!;
  const lines = await expenseRepository(tx).linesOf(expenses.map(({ id }) => id));
  return { minor: paysTotal(lines, pays), currency };
}

/** What these expenses still need before a claim: read receipts, dates, totals, merchants and categories. */
export async function claimNeeds(
  db: Orm | Tx,
  expenses: readonly StoredExpense[],
): Promise<string | null> {
  const ids = expenses.map(({ id }) => id);
  if ((await receiptScanRepository(db).pendingIds(ids)).size > 0) {
    return "A receipt is still being read.";
  }
  if (expenses.some((expense) => expense.spendDate === null || expense.totalMinor === null)) {
    return "Add a date and a total to each expense before you claim it.";
  }
  const receipts = expenses.filter(({ kind }) => kind === "receipt");
  if (receipts.some(({ merchant }) => merchant === null)) {
    return "Add a merchant to each expense before you claim it.";
  }
  const lines = await expenseRepository(db).linesOf(receipts.map(({ id }) => id));
  return lines.some(({ categoryId }) => categoryId === null)
    ? "Choose a category for each expense before you claim it."
    : null;
}
