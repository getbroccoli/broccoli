import { parseCalendarDate } from "@getbroccoli/sdk/dates";

import type { CategoryLimit, CheckLine } from "./categoryLimits";
import type { CheckExpense, SpendCheckContext } from "./expenseChecks";

export const TODAY = parseCalendarDate("2026-12-18")!;
export const MEALS = "meals";

/** A receipt with a file, inside every default limit. */
export function meal(overrides: Partial<CheckExpense> = {}): CheckExpense {
  return {
    id: "expense-1",
    kind: "receipt",
    name: overrides.merchant ?? "Taxi",
    merchant: "Taxi",
    spendDate: TODAY,
    totalMinor: 2800n,
    currency: "GBP",
    receiptTotal: null,
    people: 1,
    lines: [line()],
    receiptCount: 1,
    receiptHashes: ["hash-1"],
    claimable: true,
    ...overrides,
  };
}

export function line(overrides: Partial<CheckLine> = {}): CheckLine {
  return { id: "line-1", categoryId: MEALS, amountMinor: 2800n, paysMinor: null, ...overrides };
}

export function context(overrides: Partial<SpendCheckContext> = {}): SpendCheckContext {
  return {
    today: TODAY,
    currency: "GBP",
    receiptRequiredAboveMinor: 0n,
    maxSpendAgeDays: 90,
    limits: [],
    used: [],
    others: [],
    ...overrides,
  };
}

export function mealsLimit(overrides: Partial<CategoryLimit> = {}): CategoryLimit {
  return {
    categoryId: MEALS,
    categoryName: "Meals",
    amountMinor: 2500n,
    basis: "per_expense",
    action: "block",
    ...overrides,
  };
}
