import { parseCalendarDate } from "@getbroccoli/sdk/dates";

import type { CategoryLimit, CheckExpense, SpendCheckContext } from "./expenseChecks";

export const TODAY = parseCalendarDate("2026-12-18")!;
export const MEALS = "meals";

/** A receipt with a file, inside every default limit. */
export function meal(overrides: Partial<CheckExpense> = {}): CheckExpense {
  return {
    id: "expense-1",
    kind: "receipt",
    merchant: "Taxi",
    spendDate: TODAY,
    totalMinor: 2800n,
    currency: "GBP",
    lines: [{ categoryId: MEALS, amountMinor: 2800n }],
    receiptCount: 1,
    receiptHashes: ["hash-1"],
    claimable: true,
    ...overrides,
  };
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
