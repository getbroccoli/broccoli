import type { CalendarDate } from "@getbroccoli/sdk/dates";

import { linePays, type PayingLine } from "./paysTotal";
import { sum } from "./sum";

/** How a category limit adds up lines of that category. */
export type LimitBasis = "per_expense" | "per_person" | "per_day" | "per_month";

/** Warn leaves the claim possible; pay up to limit cuts what a line pays; block stops submit. */
export type LimitAction = "warn" | "pay_up_to_limit" | "block";

/** One category's limit. Amounts are minor units of the company currency. */
export interface CategoryLimit {
  categoryId: string;
  categoryName: string;
  amountMinor: bigint;
  basis: LimitBasis;
  action: LimitAction;
}

/** A line that counts toward its category. Mileage lines have no category. */
export interface CheckLine extends PayingLine {
  id: string;
  categoryId: string | null;
}

/** The part of an expense that limits look at. Ids sort in the order expenses were added. */
export interface LimitedExpense {
  id: string;
  spendDate: CalendarDate;
  /** How many people it covers; a limit per person multiplies by it. */
  people: number;
  lines: readonly CheckLine[];
}

/** A claimed line outside the batch. */
export interface UsedLine extends PayingLine {
  categoryId: string;
  spendDate: CalendarDate;
  claimPaid: boolean;
}

export const BASIS_PHRASE: Record<LimitBasis, string> = {
  per_expense: "an expense",
  per_person: "a person",
  per_day: "a day",
  per_month: "a month",
};

/**
 * What each line pays when "pay up to limit" cuts it. The earliest spend gets the money first, after
 * what claimed lines pay, paid claims included.
 */
export function cutLines(
  batch: readonly LimitedExpense[],
  limits: readonly CategoryLimit[],
  used: readonly UsedLine[],
): Map<string, bigint> {
  return new Map(
    limits
      .filter((limit) => limit.action === "pay_up_to_limit")
      .flatMap((limit) => cutForLimit(batch, limit, used)),
  );
}

/** What the limit allows in its period: for a limit per person, everyone the expense covers. */
export function allowedBy(limit: CategoryLimit, expense: LimitedExpense): bigint {
  return limit.basis === "per_person"
    ? limit.amountMinor * BigInt(expense.people)
    : limit.amountMinor;
}

/** The category's full amounts in the limit's period, this batch included and paid claims left out. */
export function spentOn(
  limit: CategoryLimit,
  expense: LimitedExpense,
  batch: readonly LimitedExpense[],
  used: readonly UsedLine[],
): bigint {
  if (coversOneExpense(limit.basis)) return categoryAmount(expense, limit.categoryId);
  const period = periodOf(expense, limit.basis);
  const prior = usedIn(period, limit, used)
    .filter((line) => !line.claimPaid)
    .map((line) => line.amountMinor);
  const claim = batch
    .filter((item) => periodOf(item, limit.basis) === period)
    .map((item) => categoryAmount(item, limit.categoryId));
  return sum([...prior, ...claim]);
}

export function categoryAmount(expense: LimitedExpense, categoryId: string): bigint {
  return sum(
    expense.lines.filter((line) => line.categoryId === categoryId).map((line) => line.amountMinor),
  );
}

function cutForLimit(
  batch: readonly LimitedExpense[],
  limit: CategoryLimit,
  used: readonly UsedLine[],
): [string, bigint][] {
  const left = new Map<string, bigint>();
  const cut: [string, bigint][] = [];
  for (const expense of [...batch].sort(earliestFirst)) {
    const period = periodOf(expense, limit.basis);
    const allowed = allowedBy(limit, expense);
    for (const line of expense.lines) {
      if (line.categoryId !== limit.categoryId) continue;
      const remaining = left.get(period) ?? leftAtStart(allowed, period, limit, used);
      const pays = line.amountMinor < remaining ? line.amountMinor : remaining;
      left.set(period, remaining - pays);
      if (pays < line.amountMinor) cut.push([line.id, pays]);
    }
  }
  return cut;
}

function leftAtStart(
  allowed: bigint,
  period: string,
  limit: CategoryLimit,
  used: readonly UsedLine[],
): bigint {
  const paid = sum(usedIn(period, limit, used).map(linePays));
  return paid < allowed ? allowed - paid : 0n;
}

function usedIn(
  period: string,
  { basis, categoryId }: CategoryLimit,
  used: readonly UsedLine[],
): UsedLine[] {
  if (coversOneExpense(basis)) return [];
  return used.filter(
    (row) => row.categoryId === categoryId && dayOrMonth(row.spendDate, basis) === period,
  );
}

function periodOf(expense: LimitedExpense, basis: LimitBasis): string {
  return coversOneExpense(basis) ? expense.id : dayOrMonth(expense.spendDate, basis);
}

function coversOneExpense(basis: LimitBasis): basis is "per_expense" | "per_person" {
  return basis === "per_expense" || basis === "per_person";
}

function dayOrMonth(date: CalendarDate, basis: "per_day" | "per_month"): string {
  return basis === "per_day" ? date : date.slice(0, 7);
}

function earliestFirst(left: LimitedExpense, right: LimitedExpense): number {
  if (left.spendDate !== right.spendDate) return left.spendDate < right.spendDate ? -1 : 1;
  return left.id < right.id ? -1 : 1;
}
