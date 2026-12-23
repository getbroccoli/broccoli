import { addDays, todayInLondon } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import type { Employee } from "@getbroccoli/sdk/employees";
import type { DemoPart } from "@getbroccoli/sdk/module";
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
import { mileageFields } from "./mileage";
import { perDiemFields } from "./perDiem";

/** What filling the demo company needs from Expenses. */
type DemoDeps = Pick<
  ExpensesDependencies,
  "records" | "companyCurrency" | "logger" | "exchangeRates"
>;

/** Sample expenses and claims for the demo company, written once its people exist. */
export function expensesDemo(deps: DemoDeps): DemoPart {
  return {
    async fill(ctx, tx, people) {
      if (people.length === 0) return;
      const counts = await writeDemo(deps, ctx, tx, people);
      deps.logger.info({ employeeCount: people.length, ...counts }, "Filled expenses demo data");
    },
  };
}

/** Ids collected while the fill writes, so history is one batch at the end. */
interface Book {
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

async function writeDemo(
  deps: DemoDeps,
  ctx: SecurityContext,
  tx: Tx,
  people: readonly Employee[],
): Promise<{ expenseCount: number; claimCount: number; receiptCount: number }> {
  const book: Book = {
    records: deps.records,
    ctx,
    tx,
    currency: await deps.companyCurrency.read(ctx),
    exchangeRates: deps.exchangeRates,
    categories: await categoryIds(tx),
    expenseIds: [],
    claimIds: [],
    receiptCount: 0,
  };
  for (const [index, person] of people.entries()) {
    await baseExpenses(book, person.id, index);
  }
  await showcases(book, people);
  await remember(book);
  return {
    expenseCount: book.expenseIds.length,
    claimCount: book.claimIds.length,
    receiptCount: book.receiptCount,
  };
}

/** A few not-claimed expenses for one person, one of them rejected out of a closed claim. */
async function baseExpenses(book: Book, employeeId: string, index: number): Promise<void> {
  const shift = index % 3;
  await addReceiptExpense(book, employeeId, {
    spendDate: daysAgo(4 + shift),
    merchant: "Pret",
    description: null,
    lines: [line(book, "Meals", null, "4.20")],
  });
  await addReceiptExpense(book, employeeId, {
    spendDate: daysAgo(6 + shift),
    merchant: "LNER",
    description: null,
    lines: [line(book, "Travel", null, "28.00")],
  });
  const taxi = await addReceiptExpense(book, employeeId, {
    spendDate: daysAgo(8 + shift),
    merchant: "Taxi",
    description: null,
    lines: [line(book, "Travel", null, "18.00")],
  });
  await closeRejected(book, employeeId, taxi);
  await attach(book, taxi.id, "taxi.png");
}

/**
 * Claims in the statuses the base rows do not cover, a split hotel receipt, one journey
 * past 10,000 miles and a UK per diem trip. Claims spread across the people. The journey belongs to the person who
 * can sign in: acting as someone else cannot open their unshared expenses.
 */
async function showcases(book: Book, people: readonly Employee[]): Promise<void> {
  const employeeIds = people.map(({ id }) => id);
  const at = (slot: number) => employeeIds[slot % employeeIds.length]!;
  await submitHotel(book, at(0));
  await withdrawOne(book, at(1));
  await approveToPay(book, at(2), approverFor(people, at(2)));
  await approvePaid(book, at(3), approverFor(people, at(3)));
  const signsIn = people.find((person) => person.userId !== null)?.id ?? at(0);
  await addLongMileage(book, signsIn);
  await addUkPerDiem(book, signsIn);
}

async function submitHotel(book: Book, employeeId: string): Promise<void> {
  const hotel = await addReceiptExpense(book, employeeId, {
    spendDate: daysAgo(5),
    merchant: "Premier Inn",
    description: "Client visit",
    lines: [
      line(book, "Accommodation", "Room", "89.00"),
      line(book, "Meals", "Breakfast", "12.50"),
    ],
  });
  await openClaim(book, employeeId, [hotel], "Client visit");
  await attach(book, hotel.id, "premier-inn.png");
}

async function withdrawOne(book: Book, employeeId: string): Promise<void> {
  const coffee = await addReceiptExpense(book, employeeId, {
    spendDate: daysAgo(9),
    merchant: "Costa",
    description: null,
    lines: [line(book, "Meals", null, "3.40")],
  });
  const claim = await openClaim(book, employeeId, [coffee], "Coffee");
  await expenseRepository(book.tx).releaseClaim(claim.id);
  await claimRepository(book.tx).withdraw(claim.id);
  await attach(book, coffee.id, "costa.png");
}

async function approveToPay(book: Book, employeeId: string, approverId: string): Promise<void> {
  const rail = await addReceiptExpense(book, employeeId, {
    spendDate: daysAgo(11),
    merchant: "National Rail",
    description: null,
    lines: [line(book, "Travel", null, "64.00")],
  });
  const claim = await openClaim(book, employeeId, [rail], "Rail");
  await approveThenToPay(book, claim.id, rail, approverId);
  await attach(book, rail.id, "national-rail.png");
}

async function approvePaid(book: Book, employeeId: string, approverId: string): Promise<void> {
  const desk = await addReceiptExpense(book, employeeId, {
    spendDate: daysAgo(14),
    merchant: "WeWork",
    description: null,
    lines: [line(book, "Office supplies", null, "36.00")],
  });
  const claim = await openClaim(book, employeeId, [desk], "Desk day");
  await approveThenToPay(book, claim.id, desk, approverId);
  await claimRepository(book.tx).markPaid(claim.id, {
    paidOn: daysAgo(2),
    paymentMethod: "payroll",
    paymentReference: "DEMO-PAY",
    paidTo: null,
    paymentBatchId: globalThis.crypto.randomUUID(),
  });
  await attach(book, desk.id, "wework.png");
}

/** One car journey that crosses the tax year's 10,000 miles, so it prices in two bands. */
async function addLongMileage(book: Book, employeeId: string): Promise<void> {
  const fields = await mileageFields(
    book.tx,
    employeeId,
    {
      spendDate: daysAgo(12),
      origin: "London",
      destination: "Edinburgh",
      returnJourney: false,
      miles: "10500.0",
      vehicle: "car_or_van",
      passengers: 0,
      purpose: "Client visits this year",
    },
    book.currency,
    null,
  );
  const expense = await expenseRepository(book.tx).insert(employeeId, fields);
  book.expenseIds.push(expense.id);
}

/** A day trip in the UK long enough for the 10-hour rate, lunch provided. */
async function addUkPerDiem(book: Book, employeeId: string): Promise<void> {
  const fields = await perDiemFields(
    book.tx,
    book.exchangeRates,
    {
      description: "Client workshop in Manchester",
      leaveAt: `${daysAgo(4)}T06:30`,
      returnAt: `${daysAgo(4)}T19:15`,
      placeId: null,
      meals: ["lunch"],
    },
    book.currency,
  );
  const expense = await expenseRepository(book.tx).insert(employeeId, fields);
  book.expenseIds.push(expense.id);
}

async function closeRejected(
  book: Book,
  employeeId: string,
  expense: StoredExpense,
): Promise<void> {
  const claim = await openClaim(book, employeeId, [expense], "Taxi");
  await expenseRepository(book.tx).decide(
    claim.id,
    [{ id: expense.id, status: "rejected", comment: "No receipt" }],
    null,
  );
  await claimRepository(book.tx).decide(claim.id, "closed", 0n);
}

async function openClaim(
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

async function approveThenToPay(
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

async function addReceiptExpense(
  book: Book,
  employeeId: string,
  input: ExpenseInput,
): Promise<StoredExpense> {
  const fields = await expenseFields(book.tx, input, book.currency, book.exchangeRates);
  const expense = await expenseRepository(book.tx).insert(employeeId, fields);
  book.expenseIds.push(expense.id);
  return expense;
}

async function attach(book: Book, expenseId: string, name: string): Promise<void> {
  await book.records.trusted(book.tx).addAttachment(book.ctx, {
    recordType: EXPENSE_RECORD_TYPE,
    recordId: expenseId,
    name,
    bytes: DEMO_RECEIPT_PNG,
  });
  book.receiptCount += 1;
}

async function remember(book: Book): Promise<void> {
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

async function categoryIds(tx: Tx): Promise<Map<string, string>> {
  const rows = await categoryRepository(tx).list();
  return new Map(rows.map(({ name, id }) => [name, id]));
}

function line(book: Book, category: string, description: string | null, amount: string) {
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

/** Someone other than the claimant, so a demo approval names a person. */
function approverFor(people: readonly Employee[], employeeId: string): string {
  return people.find((person) => person.id !== employeeId)?.id ?? employeeId;
}

function daysAgo(days: number): string {
  return addDays(todayInLondon(), -days);
}
