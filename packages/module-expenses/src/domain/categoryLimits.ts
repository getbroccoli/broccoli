import type { CalendarDate } from "@getbroccoli/sdk/dates";

/** How a category limit adds up lines of that category. */
export type LimitBasis = "per_expense" | "per_day" | "per_month";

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
export interface CheckLine {
  id: string;
  categoryId: string | null;
  amountMinor: bigint;
  /** What a claimed line pays when its limit cut it. Null pays the full amount. */
  paysMinor: bigint | null;
}

/** The part of an expense that limits look at. Ids sort in the order expenses were added. */
export interface LimitedExpense {
  id: string;
  spendDate: CalendarDate;
  lines: readonly CheckLine[];
}

/** Claimed lines outside the batch, one row per category and day. */
export interface UsedAmount {
  categoryId: string;
  spendDate: CalendarDate;
  /** Full amounts in claims that are not paid yet. Warn and block count these. */
  amountMinor: bigint;
  /** What the lines pay, paid claims included. Pay up to limit counts these. */
  paysMinor: bigint;
}

export const BASIS_PHRASE: Record<LimitBasis, string> = {
  per_expense: "an expense",
  per_day: "a day",
  per_month: "a month",
};

/** What each line pays when "pay up to limit" cuts it. The earliest spend gets the money first. */
export function cutLines(
  batch: readonly LimitedExpense[],
  limits: readonly CategoryLimit[],
  used: readonly UsedAmount[],
): Map<string, bigint> {
  return new Map(
    limits
      .filter((limit) => limit.action === "pay_up_to_limit")
      .flatMap((limit) => cutForLimit(batch, limit, used)),
  );
}

/** The category's full amounts in the limit's period, this batch included. */
export function spentOn(
  limit: CategoryLimit,
  expense: LimitedExpense,
  batch: readonly LimitedExpense[],
  used: readonly UsedAmount[],
): bigint {
  if (limit.basis === "per_expense") return categoryAmount(expense, limit.categoryId);
  const period = periodOf(expense, limit.basis);
  const prior = usedIn(period, limit, used).map((row) => row.amountMinor);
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

export function sum(amounts: readonly bigint[]): bigint {
  return amounts.reduce((total, amount) => total + amount, 0n);
}

function cutForLimit(
  batch: readonly LimitedExpense[],
  limit: CategoryLimit,
  used: readonly UsedAmount[],
): [string, bigint][] {
  const left = new Map<string, bigint>();
  const cut: [string, bigint][] = [];
  for (const expense of [...batch].sort(earliestFirst)) {
    const period = periodOf(expense, limit.basis);
    for (const line of expense.lines) {
      if (line.categoryId !== limit.categoryId) continue;
      const remaining = left.get(period) ?? leftAtStart(period, limit, used);
      const pays = line.amountMinor < remaining ? line.amountMinor : remaining;
      left.set(period, remaining - pays);
      if (pays < line.amountMinor) cut.push([line.id, pays]);
    }
  }
  return cut;
}

function leftAtStart(period: string, limit: CategoryLimit, used: readonly UsedAmount[]): bigint {
  const paid = sum(usedIn(period, limit, used).map((row) => row.paysMinor));
  return paid < limit.amountMinor ? limit.amountMinor - paid : 0n;
}

function usedIn(
  period: string,
  { basis, categoryId }: CategoryLimit,
  used: readonly UsedAmount[],
): UsedAmount[] {
  if (basis === "per_expense") return [];
  return used.filter(
    (row) => row.categoryId === categoryId && dayOrMonth(row.spendDate, basis) === period,
  );
}

function periodOf(expense: LimitedExpense, basis: LimitBasis): string {
  return basis === "per_expense" ? expense.id : dayOrMonth(expense.spendDate, basis);
}

function dayOrMonth(date: CalendarDate, basis: "per_day" | "per_month"): string {
  return basis === "per_day" ? date : date.slice(0, 7);
}

function earliestFirst(left: LimitedExpense, right: LimitedExpense): number {
  if (left.spendDate !== right.spendDate) return left.spendDate < right.spendDate ? -1 : 1;
  return left.id < right.id ? -1 : 1;
}
