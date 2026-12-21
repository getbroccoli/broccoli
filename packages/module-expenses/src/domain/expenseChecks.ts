import { addDays, formatShortDay, type CalendarDate } from "@getbroccoli/sdk/dates";
import { moneyText } from "@getbroccoli/sdk/money";

import { expenseName } from "./expenseLines";

/** How a category limit adds up lines of that category. */
export type LimitBasis = "per_expense" | "per_day" | "per_month";

/** Warn leaves the claim possible; block stops submit. */
export type LimitAction = "warn" | "block";

/** One category's limit. Amounts are minor units of the company currency. */
export interface CategoryLimit {
  categoryId: string;
  categoryName: string;
  amountMinor: bigint;
  basis: LimitBasis;
  action: LimitAction;
}

/** A line that counts toward its category. Mileage lines have no category. */
export interface CheckLine {
  categoryId: string | null;
  amountMinor: bigint;
}

/** One expense in the batch being checked. The batch is one claim, or one unclaimed expense. */
export interface CheckExpense {
  id: string;
  kind: "receipt" | "mileage" | "per_diem";
  merchant: string | null;
  spendDate: CalendarDate;
  totalMinor: bigint;
  currency: string;
  lines: readonly CheckLine[];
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
  kind: CheckExpense["kind"];
  merchant: string | null;
  spendDate: CalendarDate;
  totalMinor: bigint;
  currency: string;
  receiptHashes: readonly string[];
  readable: boolean;
}

/** Submitted and approved lines outside the batch, one row per category and day. */
export interface UsedAmount {
  categoryId: string;
  spendDate: CalendarDate;
  amountMinor: bigint;
}

/** Facts the pure check needs. The batch's own lines are the expenses, not `used`. */
export interface SpendCheckContext {
  today: CalendarDate;
  currency: string;
  receiptRequiredAboveMinor: bigint;
  maxSpendAgeDays: number;
  limits: readonly CategoryLimit[];
  used: readonly UsedAmount[];
  others: readonly DuplicateCandidate[];
}

export type ExpenseCheckCode =
  "missing_receipt" | "too_old" | "in_future" | "over_limit" | "possible_duplicate";

/** A warning. `reason` is set only when the check stops a submit. */
export interface ExpenseCheck {
  expenseId: string;
  code: ExpenseCheckCode;
  text: string;
  reason: string | null;
}

const BASIS_PHRASE: Record<LimitBasis, string> = {
  per_expense: "an expense",
  per_day: "a day",
  per_month: "a month",
};

/** Warnings for each expense. A blocking `reason` is what submit refuses with. */
export function checkExpenses(
  expenses: readonly CheckExpense[],
  context: SpendCheckContext,
): ExpenseCheck[] {
  return expenses.flatMap((expense) => checksFor(expense, expenses, context));
}

/** The sentences that stop a submit, each once, in check order. */
export function refusalMessage(checks: readonly ExpenseCheck[]): string | null {
  const reasons = [
    ...new Set(checks.flatMap((check) => (check.reason === null ? [] : [check.reason]))),
  ];
  return reasons.length === 0 ? null : reasons.join(" ");
}

function checksFor(
  expense: CheckExpense,
  batch: readonly CheckExpense[],
  context: SpendCheckContext,
): ExpenseCheck[] {
  return [
    receiptCheck(expense, context),
    ageCheck(expense, context),
    futureCheck(expense, context),
    ...limitChecks(expense, batch, context),
    duplicateCheck(expense, batch, context),
  ].filter((check): check is ExpenseCheck => check !== null);
}

function receiptCheck(expense: CheckExpense, context: SpendCheckContext): ExpenseCheck | null {
  if (expense.kind !== "receipt" || expense.receiptCount > 0) return null;
  if (expense.totalMinor <= context.receiptRequiredAboveMinor) return null;
  const threshold = money(context.receiptRequiredAboveMinor, context);
  const reason = `${nameOf(expense)} needs a receipt: it's over ${threshold}.`;
  return found(expense, "missing_receipt", "Missing receipt", reason);
}

function ageCheck(expense: CheckExpense, context: SpendCheckContext): ExpenseCheck | null {
  if (!expense.claimable) return null;
  const earliest = addDays(context.today, -context.maxSpendAgeDays);
  if (expense.spendDate >= earliest) return null;
  const reason = `${nameOf(expense)} is too old to claim: a spend can be at most ${context.maxSpendAgeDays} days old.`;
  return found(expense, "too_old", "Too old to claim", reason);
}

function futureCheck(expense: CheckExpense, context: SpendCheckContext): ExpenseCheck | null {
  if (expense.spendDate <= context.today) return null;
  return found(
    expense,
    "in_future",
    "In the future",
    `${nameOf(expense)}'s spend date is in the future.`,
  );
}

function limitChecks(
  expense: CheckExpense,
  batch: readonly CheckExpense[],
  context: SpendCheckContext,
): ExpenseCheck[] {
  return [...context.limits]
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
  const spent = spentOn(limit, expense, batch, context);
  if (spent <= limit.amountMinor) return null;
  const phrase = `${BASIS_PHRASE[limit.basis]} limit (${money(spent, context)} used)`;
  const reason =
    limit.action === "block"
      ? `${limit.categoryName} is over its ${money(limit.amountMinor, context)} ${phrase}.`
      : null;
  return found(expense, "over_limit", `Over the ${limit.categoryName} limit`, reason);
}

function spentOn(
  limit: CategoryLimit,
  expense: CheckExpense,
  batch: readonly CheckExpense[],
  context: SpendCheckContext,
): bigint {
  if (limit.basis === "per_expense") return categoryAmount(expense, limit.categoryId);
  const counts = (date: CalendarDate) => samePeriod(date, expense.spendDate, limit.basis);
  const prior = sum(
    context.used
      .filter((row) => row.categoryId === limit.categoryId && counts(row.spendDate))
      .map((row) => row.amountMinor),
  );
  const claim = sum(
    batch
      .filter((item) => counts(item.spendDate))
      .map((item) => categoryAmount(item, limit.categoryId)),
  );
  return prior + claim;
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
    : found(expense, "possible_duplicate", duplicateText(match), null);
}

function namedSiblings(
  expense: CheckExpense,
  batch: readonly CheckExpense[],
): DuplicateCandidate[] {
  return batch
    .filter((other) => other.id !== expense.id)
    .map((other) => ({
      id: other.id,
      kind: other.kind,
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

function duplicateText(other: DuplicateCandidate): string {
  if (!other.readable) return "Possible duplicate";
  const who = expenseName(other.kind, other.merchant);
  const amount = moneyText({ minor: other.totalMinor, currency: other.currency });
  return `Maybe a duplicate of ${who} · ${amount} · ${formatShortDay(other.spendDate)}`;
}

function categoryAmount(expense: CheckExpense, categoryId: string): bigint {
  return sum(
    expense.lines.filter((line) => line.categoryId === categoryId).map((line) => line.amountMinor),
  );
}

function samePeriod(date: CalendarDate, spendDate: CalendarDate, basis: LimitBasis): boolean {
  if (basis === "per_day") return date === spendDate;
  return date.slice(0, 7) === spendDate.slice(0, 7);
}

function nameOf(expense: CheckExpense): string {
  return expenseName(expense.kind, expense.merchant);
}

function money(minor: bigint, context: SpendCheckContext): string {
  return moneyText({ minor, currency: context.currency });
}

function sum(amounts: readonly bigint[]): bigint {
  return amounts.reduce((total, amount) => total + amount, 0n);
}

function found(
  expense: CheckExpense,
  code: ExpenseCheckCode,
  text: string,
  reason: string | null,
): ExpenseCheck {
  return { expenseId: expense.id, code, text, reason };
}
