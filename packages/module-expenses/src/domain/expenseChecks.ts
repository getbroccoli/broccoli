import { addDays, type CalendarDate, formatDay } from "@getbroccoli/sdk/dates";
import { type Money, moneyText } from "@getbroccoli/sdk/money";

import {
  BASIS_PHRASE,
  categoryAmount,
  type CategoryLimit,
  cutLines,
  type LimitedExpense,
  spentOn,
  type UsedLine,
} from "./categoryLimits";
import { paysTotal } from "./paysTotal";

/** One expense in the batch being checked. The batch is one claim, or one unclaimed expense. */
export interface CheckExpense extends LimitedExpense {
  kind: "receipt" | "mileage" | "per_diem";
  /** What a refusal or a duplicate warning calls it. */
  name: string;
  merchant: string | null;
  totalMinor: bigint;
  currency: string;
  /** The total read from the receipt. Null when nothing was read. */
  receiptTotal: Money | null;
  receiptCount: number;
  receiptHashes: readonly string[];
  /** False once it sits in a claim. Age is a submit check, not a note on history. */
  claimable: boolean;
}

/**
 * Another of the employee's expenses. An unreadable one still matches, so a private draft is not
 * named.
 */
export interface DuplicateCandidate {
  id: string;
  name: string;
  merchant: string | null;
  spendDate: CalendarDate;
  totalMinor: bigint;
  currency: string;
  receiptHashes: readonly string[];
  readable: boolean;
}

/** Facts the pure check needs. The batch's own lines are the expenses, not `used`. */
export interface SpendCheckContext {
  today: CalendarDate;
  currency: string;
  receiptRequiredAboveMinor: bigint;
  maxSpendAgeDays: number;
  limits: readonly CategoryLimit[];
  used: readonly UsedLine[];
  others: readonly DuplicateCandidate[];
}

export type ExpenseCheckCode =
  | "missing_receipt"
  | "receipt_total_differs"
  | "too_old"
  | "in_future"
  | "over_limit"
  | "cut_to_limit"
  | "possible_duplicate";

/** A warning. `reason` is set only when the check stops a submit. */
export interface ExpenseCheck {
  expenseId: string;
  code: ExpenseCheckCode;
  text: string;
  reason: string | null;
}

/** Warnings for each expense. A blocking `reason` is what submit refuses with. */
export function checkExpenses(
  expenses: readonly CheckExpense[],
  context: SpendCheckContext,
): ExpenseCheck[] {
  const pays = paidAmounts(expenses, context);
  return expenses.flatMap((expense) => [
    ...checksFor(expense, expenses, context),
    ...cutCheck(expense, pays, context),
  ]);
}

/** Past this many sentences a refusal only says there are more, so it stays readable. */
const MAX_REFUSAL_REASONS = 5;

/** Why these checks stop a submit; null when none does. */
export function refusalMessage(checks: readonly ExpenseCheck[]): string | null {
  return joinedReasons(checks.flatMap(({ reason }) => (reason === null ? [] : [reason])));
}

/** The first of these sentences, each once, and whether there are more; null for none. */
export function joinedReasons(all: readonly string[]): string | null {
  const reasons = [...new Set(all)];
  if (reasons.length === 0) return null;
  const shown = reasons.slice(0, MAX_REFUSAL_REASONS).join(" ");
  return reasons.length > MAX_REFUSAL_REASONS ? `${shown} The claim has more problems.` : shown;
}

/** What each cut line pays: fixed once claimed, worked out for the batch before that. */
export function paidAmounts(
  expenses: readonly CheckExpense[],
  context: Pick<SpendCheckContext, "limits" | "used">,
): Map<string, bigint> {
  const claimed = expenses
    .filter((expense) => !expense.claimable)
    .flatMap((expense) => expense.lines)
    .flatMap(({ id, paysMinor }): [string, bigint][] =>
      paysMinor === null ? [] : [[id, paysMinor]],
    );
  const unclaimed = expenses.filter((expense) => expense.claimable);
  return new Map([...claimed, ...cutLines(unclaimed, context.limits, context.used)]);
}

function checksFor(
  expense: CheckExpense,
  batch: readonly CheckExpense[],
  context: SpendCheckContext,
): ExpenseCheck[] {
  return [
    receiptCheck(expense, context),
    receiptTotalCheck(expense),
    ageCheck(expense, context),
    futureCheck(expense, context),
    ...limitChecks(expense, batch, context),
    duplicateCheck(expense, batch, context),
  ].filter((check): check is ExpenseCheck => check !== null);
}

function receiptCheck(expense: CheckExpense, context: SpendCheckContext): ExpenseCheck | null {
  if (expense.kind !== "receipt" || expense.receiptCount > 0) return null;
  if (expense.totalMinor <= context.receiptRequiredAboveMinor) return null;
  const needsReceipt = `${expense.name} needs a receipt`;
  // At zero every receipt expense needs one, so there is no limit to name.
  const reason =
    context.receiptRequiredAboveMinor === 0n
      ? `${needsReceipt}.`
      : `${needsReceipt}: it's over ${money(context.receiptRequiredAboveMinor, context)}.`;
  return found(expense, "missing_receipt", "Missing receipt", reason);
}

function receiptTotalCheck(expense: CheckExpense): ExpenseCheck | null {
  const { receiptTotal, totalMinor, currency } = expense;
  if (receiptTotal === null || receiptTotal.currency !== currency) return null;
  if (receiptTotal.minor === totalMinor) return null;
  const total = moneyText({ minor: totalMinor, currency });
  const text = `The receipt says ${moneyText(receiptTotal)}, the total is ${total}.`;
  return found(expense, "receipt_total_differs", text, null);
}

function ageCheck(expense: CheckExpense, context: SpendCheckContext): ExpenseCheck | null {
  if (!expense.claimable) return null;
  const earliest = addDays(context.today, -context.maxSpendAgeDays);
  if (expense.spendDate >= earliest) return null;
  const reason = `${expense.name} is too old to claim: a spend can be at most ${context.maxSpendAgeDays} days old.`;
  return found(expense, "too_old", "Too old to claim", reason);
}

function futureCheck(expense: CheckExpense, context: SpendCheckContext): ExpenseCheck | null {
  if (expense.spendDate <= context.today) return null;
  return found(
    expense,
    "in_future",
    "In the future",
    `${expense.name}'s spend date is in the future.`,
  );
}

function limitChecks(
  expense: CheckExpense,
  batch: readonly CheckExpense[],
  context: SpendCheckContext,
): ExpenseCheck[] {
  return context.limits
    .filter((limit) => limit.action !== "pay_up_to_limit")
    .sort((left, right) => left.categoryName.localeCompare(right.categoryName))
    .flatMap((limit) => {
      const over = overLimit(expense, batch, context, limit);
      return over === null ? [] : [over];
    });
}

function overLimit(
  expense: CheckExpense,
  batch: readonly CheckExpense[],
  context: SpendCheckContext,
  limit: CategoryLimit,
): ExpenseCheck | null {
  if (categoryAmount(expense, limit.categoryId) === 0n) return null;
  const spent = spentOn(limit, expense, batch, context.used);
  if (spent <= limit.amountMinor) return null;
  const phrase = `${BASIS_PHRASE[limit.basis]} limit (${money(spent, context)} used)`;
  const reason =
    limit.action === "block"
      ? `${limit.categoryName} is over its ${money(limit.amountMinor, context)} ${phrase}.`
      : null;
  return found(expense, "over_limit", `Over the ${limit.categoryName} limit`, reason);
}

/** Tells the employee what they get before claiming, and the approver what the claim pays. */
function cutCheck(
  expense: CheckExpense,
  pays: ReadonlyMap<string, bigint>,
  context: SpendCheckContext,
): ExpenseCheck[] {
  const cut = expense.lines.filter((line) => pays.has(line.id));
  if (cut.length === 0) return [];
  const paid = paysTotal(expense.lines, pays);
  const { totalMinor, currency } = expense;
  const amounts = `${moneyText({ minor: paid, currency })} of ${moneyText({ minor: totalMinor, currency })}`;
  if (!expense.claimable) return [found(expense, "cut_to_limit", `Pays ${amounts}`, null)];
  const rules = context.limits
    .filter((limit) => cut.some((line) => line.categoryId === limit.categoryId))
    .map(
      (limit) =>
        `${limit.categoryName} pays up to ${money(limit.amountMinor, context)} ${BASIS_PHRASE[limit.basis]}.`,
    );
  return [found(expense, "cut_to_limit", [`You get ${amounts}.`, ...rules].join(" "), null)];
}

function duplicateCheck(
  expense: CheckExpense,
  batch: readonly CheckExpense[],
  context: SpendCheckContext,
): ExpenseCheck | null {
  const others = [...context.others, ...namedSiblings(expense, batch)];
  const match = others.find(
    (other) => other.id !== expense.id && (sameSpend(expense, other) || sameFile(expense, other)),
  );
  return match === undefined
    ? null
    : found(expense, "possible_duplicate", duplicateText(expense, match, context.today), null);
}

function namedSiblings(
  expense: CheckExpense,
  batch: readonly CheckExpense[],
): DuplicateCandidate[] {
  return batch
    .filter((other) => other.id !== expense.id)
    .map((other) => ({
      id: other.id,
      name: other.name,
      merchant: other.merchant,
      spendDate: other.spendDate,
      totalMinor: other.totalMinor,
      currency: other.currency,
      receiptHashes: other.receiptHashes,
      readable: true,
    }));
}

function sameSpend(expense: CheckExpense, other: DuplicateCandidate): boolean {
  return (
    expense.merchant !== null &&
    other.merchant !== null &&
    expense.merchant === other.merchant &&
    expense.spendDate === other.spendDate &&
    expense.totalMinor === other.totalMinor &&
    expense.currency === other.currency
  );
}

function sameFile(expense: CheckExpense, other: DuplicateCandidate): boolean {
  const hashes = new Set(expense.receiptHashes.filter((hash) => hash.length > 0));
  return other.receiptHashes.some((hash) => hashes.has(hash));
}

function duplicateText(
  expense: CheckExpense,
  other: DuplicateCandidate,
  today: CalendarDate,
): string {
  if (!other.readable) return "Possible duplicate";
  const amount = moneyText({ minor: other.totalMinor, currency: other.currency });
  // Two expenses with one file may differ in everything else, so say what they share.
  const link = sameSpend(expense, other) ? "Maybe a duplicate of" : "Same receipt as";
  return `${link} ${other.name} · ${amount} · ${formatDay(other.spendDate, today)}`;
}

function money(minor: bigint, context: SpendCheckContext): string {
  return moneyText({ minor, currency: context.currency });
}

function found(
  expense: CheckExpense,
  code: ExpenseCheckCode,
  text: string,
  reason: string | null,
): ExpenseCheck {
  return { expenseId: expense.id, code, text, reason };
}
