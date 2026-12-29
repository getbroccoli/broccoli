import { addDays, todayInLondon } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import type { Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  categoryRepository,
  claimRepository,
  expenseRepository,
  type StoredClaim,
  type StoredExpense,
} from "../db";
import { CLAIM_RECORD_TYPE } from "./claimRecordType";
import { DEMO_RECEIPT_PNG } from "./demoReceipt";
import type { ExpensesDependencies } from "./dependencies";
import { expenseFields, type ExpenseInput } from "./expenseInput";
import { EXPENSE_RECORD_TYPE } from "./expenseRecordType";

/** What filling the demo company needs from Expenses. */
export type DemoDeps = Pick<
  ExpensesDependencies,
  "records" | "companyCurrency" | "logger" | "exchangeRates"
>;

/** Ids collected while the fill writes, so history is one batch at the end. */
export interface Book {
  records: Records;
  ctx: SecurityContext;
  tx: Tx;
  currency: string;
  exchangeRates: DemoDeps["exchangeRates"];
  categories: Map<string, string>;
  expenseIds: string[];
  claimIds: string[];
  receiptCount: number;
}

export async function openClaim(
  book: Book,
  employeeId: string,
  expenses: readonly StoredExpense[],
  title: string | null,
): Promise<StoredClaim> {
  const total = expenses.reduce((sum, expense) => sum + (expense.totalMinor ?? 0n), 0n);
  const claim = await claimRepository(book.tx).insert({
    employeeId,
    title,
    submittedTotalMinor: total,
    totalMinor: total,
    totalCurrency: expenses[0]!.totalCurrency,
  });
  const ids = expenses.map(({ id }) => id);
  await expenseRepository(book.tx).markClaimed(ids, claim.id, new Map());
  book.claimIds.push(claim.id);
  return claim;
}

export async function approveThenToPay(
  book: Book,
  claimId: string,
  expense: StoredExpense,
  approverId: string,
): Promise<void> {
  await expenseRepository(book.tx).decide(
    claimId,
    [{ id: expense.id, status: "approved", comment: null }],
    approverId,
  );
  await claimRepository(book.tx).decide(claimId, "to_pay", expense.totalMinor ?? 0n);
}

export async function addReceiptExpense(
  book: Book,
  employeeId: string,
  input: ExpenseInput,
): Promise<StoredExpense> {
  const fields = await expenseFields(book.tx, input, book.currency, book.exchangeRates);
  const expense = await expenseRepository(book.tx).insert(employeeId, fields);
  book.expenseIds.push(expense.id);
  return expense;
}

/** Files differ in bytes unless they name the same `receipt`, as one attached to two expenses does. */
export async function attach(
  book: Book,
  expenseId: string,
  name: string,
  receipt = expenseId,
): Promise<void> {
  await book.records.trusted(book.tx).addAttachment(book.ctx, {
    recordType: EXPENSE_RECORD_TYPE,
    recordId: expenseId,
    name,
    bytes: Buffer.concat([DEMO_RECEIPT_PNG, Buffer.from(receipt)]),
  });
  book.receiptCount += 1;
}

export async function remember(book: Book): Promise<void> {
  const trusted = book.records.trusted(book.tx);
  await trusted.appendHistory(book.ctx, {
    recordType: EXPENSE_RECORD_TYPE,
    operation: "CREATED",
    cause: { kind: "ADDED_WITH_DEMO" },
    records: book.expenseIds.map((recordId) => ({ recordId, changes: [] })),
  });
  await trusted.appendHistory(book.ctx, {
    recordType: CLAIM_RECORD_TYPE,
    operation: "CREATED",
    cause: { kind: "ADDED_WITH_DEMO" },
    records: book.claimIds.map((recordId) => ({ recordId, changes: [] })),
  });
}

export async function categoryIds(tx: Tx): Promise<Map<string, string>> {
  const rows = await categoryRepository(tx).list();
  return new Map(rows.map(({ name, id }) => [name, id]));
}

export function line(book: Book, category: string, description: string | null, amount: string) {
  return {
    categoryId: categoryId(book.categories, category),
    description,
    amount,
    vatRate: "standard_20" as const,
  };
}

function categoryId(categories: Map<string, string>, name: string): string {
  const id = categories.get(name);
  if (!id) throw new Error(`There is no ${name} category.`);
  return id;
}

export function daysAgo(days: number): string {
  return addDays(todayInLondon(), -days);
}
