import { parseCalendarDate, type CalendarDate } from "@getbroccoli/sdk/dates";

import type { CountedLine, StoredExpense, StoredLine } from "../db";
import type {
  CategoryLimit,
  CheckExpense,
  DuplicateCandidate,
  ExpenseCheck,
  SpendCheckContext,
  UsedAmount,
} from "../domain";
import { checkExpenses, paidAmounts } from "../domain";
import { isClaimable } from "./expenseRecordType";

/** How many files an expense has, and their SHA-256 hashes. */
export interface ReceiptFact {
  count: number;
  hashes: readonly string[];
}

/** Facts a batch of expenses is checked against. */
export interface CheckFacts {
  /** Expenses this caller may read. Batches and their lines come from here. */
  expenses: StoredExpense[];
  /** Every expense of the employee, so a private draft can still match as a duplicate. */
  owned: StoredExpense[];
  /** What each owned expense is called. */
  names: ReadonlyMap<string, string>;
  receipts: ReadonlyMap<string, ReceiptFact>;
  settings: { receiptRequiredAboveMinor: bigint; maxSpendAgeDays: number };
  limits: CategoryLimit[];
  counted: CountedLine[];
  currency: string;
  today: CalendarDate;
}

/** What the checks say about a batch. */
export interface BatchResult {
  checks: ExpenseCheck[];
  /** What each line pays that a limit cut, by line id. */
  pays: Map<string, bigint>;
}

/** Checks one claim, or one unclaimed expense. */
export function evaluate(
  batch: readonly StoredExpense[],
  lines: readonly StoredLine[],
  facts: CheckFacts,
): BatchResult {
  const expenses = batch.flatMap((expense) => {
    const check = toCheck(expense, lines, facts);
    return check ? [check] : [];
  });
  const context = contextOf(batch, facts);
  return {
    checks: checkExpenses(expenses, context),
    pays: paidAmounts(expenses, context),
  };
}

/** A category's limit when all three parts are set. */
export function limitsOf(
  categories: readonly {
    id: string;
    name: string;
    limitAmountMinor: bigint | null;
    limitBasis: CategoryLimit["basis"] | null;
    limitAction: CategoryLimit["action"] | null;
  }[],
): CategoryLimit[] {
  return categories.flatMap((category) =>
    category.limitAmountMinor === null ||
    category.limitBasis === null ||
    category.limitAction === null
      ? []
      : [
          {
            categoryId: category.id,
            categoryName: category.name,
            amountMinor: category.limitAmountMinor,
            basis: category.limitBasis,
            action: category.limitAction,
          },
        ],
  );
}

/**
 * One batch per claim, including siblings the caller did not ask for, so a limit sees the whole
 * claim. An unclaimed expense is a batch of its own.
 */
export function batchesOf(
  requested: readonly StoredExpense[],
  all: readonly StoredExpense[],
): StoredExpense[][] {
  const seen = new Set<string>();
  const batches: StoredExpense[][] = [];
  for (const expense of requested) {
    const key = expense.claimId ?? expense.id;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!expense.claimId) {
      batches.push([expense]);
      continue;
    }
    const siblings = all.filter((row) => row.claimId === expense.claimId);
    batches.push(siblings.some((row) => row.id === expense.id) ? siblings : [expense, ...siblings]);
  }
  return batches;
}

function contextOf(batch: readonly StoredExpense[], facts: CheckFacts): SpendCheckContext {
  const ids = new Set(batch.map((expense) => expense.id));
  return {
    today: facts.today,
    currency: facts.currency,
    receiptRequiredAboveMinor: facts.settings.receiptRequiredAboveMinor,
    maxSpendAgeDays: facts.settings.maxSpendAgeDays,
    limits: facts.limits,
    used: usedAmounts(facts.counted, ids),
    others: candidates(facts, ids),
  };
}

function toCheck(
  expense: StoredExpense,
  lines: readonly StoredLine[],
  { names, receipts }: CheckFacts,
): CheckExpense | null {
  // A receipt waiting on its scan has no spend yet, so age, limits and duplicates do not apply.
  const spendDate = expense.spendDate === null ? null : parseCalendarDate(expense.spendDate);
  if (!spendDate || expense.totalMinor === null) return null;
  const files = receipts.get(expense.id);
  return {
    id: expense.id,
    kind: expense.kind,
    name: names.get(expense.id)!,
    merchant: expense.merchant,
    spendDate,
    totalMinor: expense.totalMinor,
    currency: expense.totalCurrency,
    receiptTotal:
      expense.receiptTotalMinor === null || expense.receiptTotalCurrency === null
        ? null
        : { minor: expense.receiptTotalMinor, currency: expense.receiptTotalCurrency },
    lines: lines.filter((line) => line.expenseId === expense.id),
    receiptCount: files?.count ?? 0,
    receiptHashes: files?.hashes ?? [],
    claimable: isClaimable(expense),
  };
}

function candidates(
  { owned, expenses, names, receipts }: CheckFacts,
  batchIds: ReadonlySet<string>,
): DuplicateCandidate[] {
  const readableIds = new Set(expenses.map(({ id }) => id));
  return owned.flatMap((expense) => {
    if (batchIds.has(expense.id) || expense.totalMinor === null) return [];
    const spendDate = expense.spendDate === null ? null : parseCalendarDate(expense.spendDate);
    if (!spendDate) return [];
    return [
      {
        id: expense.id,
        name: names.get(expense.id)!,
        merchant: expense.merchant,
        spendDate,
        totalMinor: expense.totalMinor,
        currency: expense.totalCurrency,
        receiptHashes: receipts.get(expense.id)?.hashes ?? [],
        readable: readableIds.has(expense.id),
      },
    ];
  });
}

function usedAmounts(lines: readonly CountedLine[], batchIds: ReadonlySet<string>): UsedAmount[] {
  const totals = new Map<string, UsedAmount>();
  for (const line of lines) {
    if (batchIds.has(line.expenseId)) continue;
    const spendDate = parseCalendarDate(line.spendDate);
    if (!spendDate) continue;
    const key = `${line.categoryId}|${spendDate}`;
    const current = totals.get(key);
    totals.set(key, {
      categoryId: line.categoryId,
      spendDate,
      amountMinor: (current?.amountMinor ?? 0n) + (line.claimPaid ? 0n : line.amountMinor),
      paysMinor: (current?.paysMinor ?? 0n) + (line.paysMinor ?? line.amountMinor),
    });
  }
  return [...totals.values()];
}
