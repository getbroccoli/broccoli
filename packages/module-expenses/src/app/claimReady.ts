import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { Money } from "@getbroccoli/sdk/money";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  expenseRepository,
  receiptScanRepository,
  type StoredExpense,
  type StoredLine,
} from "../db";
import { claimCurrency, joinedReasons, paysTotal } from "../domain";
import { expenseNames } from "./expenseNames";
import { isClaimable, mayDo } from "./expenseRecordType";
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
export async function notClaimable(
  ctx: SecurityContext,
  ids: readonly string[],
  own: readonly StoredExpense[],
): Promise<ApplicationError | null> {
  if (own.length !== ids.length) return new ApplicationError("NOT_FOUND", NO_SUCH_EXPENSE);
  if (!own.every(isClaimable)) {
    return new ApplicationError("CONFLICT", "An expense is already in a claim.");
  }
  for (const expense of own) {
    if (!(await mayDo(ctx, "update", expense))) {
      return new ApplicationError("FORBIDDEN", "You are not allowed to claim these expenses.");
    }
  }
  return null;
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

/**
 * What each expense still needs before a claim, by name: "Pret needs a date and a category." Null
 * when they are ready.
 */
export async function claimNeeds(
  db: Orm | Tx,
  expenses: readonly StoredExpense[],
): Promise<string | null> {
  const ids = expenses.map(({ id }) => id);
  const pending = await receiptScanRepository(db).pendingIds(ids);
  const lines = Map.groupBy(await expenseRepository(db).linesOf(ids), (line) => line.expenseId);
  const names = await expenseNames(db, expenses);
  return joinedReasons(
    expenses.flatMap((expense) => {
      const name = names.get(expense.id)!;
      if (pending.has(expense.id)) return `${name} has a receipt that is still being read.`;
      const missing = missingDetails(expense, lines.get(expense.id) ?? []);
      return missing.length > 0 ? `${name} needs ${LIST.format(missing)}.` : [];
    }),
  );
}

const LIST = new Intl.ListFormat("en-GB", { type: "conjunction" });

function missingDetails(expense: StoredExpense, lines: readonly StoredLine[]): string[] {
  const isReceipt = expense.kind === "receipt";
  return [
    ...(expense.spendDate === null ? ["a date"] : []),
    ...(expense.totalMinor === null ? ["a total"] : []),
    ...(isReceipt && expense.merchant === null ? ["a merchant"] : []),
    ...(isReceipt && lines.some(({ categoryId }) => categoryId === null) ? ["a category"] : []),
  ];
}
