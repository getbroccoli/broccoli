import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { Files, ReceiptReadResult, ReceiptReading } from "@getbroccoli/sdk/files";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { EXPENSE_RECORD_TYPE } from "../../src/app";

import { expensesServices } from "./services";

type ReceiptServices = ReturnType<typeof expensesServices>;

export interface ReceiptFilesOptions {
  queue?: boolean;
  available?: boolean;
}

/** A reading field the model did not see. */
export const UNREAD = { unread: "missing" } as const;

/** A reading where every field is unread. */
export const UNREAD_FIELDS: ReceiptReading = {
  merchant: UNREAD,
  date: UNREAD,
  total: UNREAD,
  currency: UNREAD,
  net: UNREAD,
  vatAmount: UNREAD,
  vatRate: UNREAD,
  tip: UNREAD,
  discount: UNREAD,
  receiptNumber: UNREAD,
  country: UNREAD,
  categoryName: UNREAD,
  items: UNREAD,
};

/** A files port whose receipt reading is decided by the test. `reads` records each request. */
export function fakeFiles({ queue = true, available = true }: ReceiptFilesOptions = {}) {
  const reads: { attachmentId: string; categoryNames: readonly string[] }[] = [];
  const files: Files = {
    readReceipt: (_tx, { attachmentId, categoryNames = [] }) => {
      reads.push({ attachmentId, categoryNames });
      return Promise.resolve(queue);
    },
    receiptReadingAvailable: () => Promise.resolve(available),
  };
  return { files, reads };
}

/** Expense services whose files port is `fakeFiles`. */
export function servicesWith(orm: Orm, options: ReceiptFilesOptions = {}) {
  const { files, reads } = fakeFiles(options);
  return { services: expensesServices(orm, undefined, { files }), reads };
}

/** One confident field on a reading. */
export function field(value: string, confidence = 0.8) {
  return { value, confidence };
}

/** Stores a file on the expense and returns it. */
export function attach(
  services: ReceiptServices,
  transact: Transact,
  ctx: SecurityContext,
  expenseId: string,
  bytes = "receipt",
) {
  return transact((tx) =>
    services.records.trusted(tx).addAttachment(ctx, {
      recordType: EXPENSE_RECORD_TYPE,
      recordId: expenseId,
      name: "receipt.txt",
      bytes: Buffer.from(bytes),
    }),
  );
}

/** An empty receipt with one file queued for reading. */
export async function preparedScan(
  services: ReceiptServices,
  ctx: SecurityContext,
  transact: Transact,
) {
  const expense = await services.expenses.prepareReceipt(ctx);
  const attachment = await attach(services, transact, ctx, expense.id);
  await services.expenses.syncReceipt(ctx, {
    expenseId: expense.id,
    attachmentId: attachment.id,
    removed: false,
  });
  return { expenseId: expense.id, attachmentId: attachment.id };
}

/** Delivers a reading through the same transaction the server uses. */
export function deliver(
  services: ReceiptServices,
  transact: Transact,
  attachmentId: string,
  result: ReceiptReadResult,
) {
  return transact((tx) => services.expenses.applyReceiptRead(tx, { attachmentId, ...result }));
}

/** The expense as a caller reads it back. */
export function expenseOf(services: ReceiptServices, ctx: SecurityContext, expenseId: string) {
  return services.expenses
    .readExpenses(ctx, [expenseId])
    .then((expenses) => expenses.get(expenseId)!);
}
