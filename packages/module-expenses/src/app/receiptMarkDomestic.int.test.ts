import type { Files, ReceiptReadResult, ReceiptReading } from "@getbroccoli/sdk/files";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { categoryId, expect, expensesEmployee, expensesServices, test } from "#test/support";

import { EXPENSE_RECORD_TYPE } from "./expenseRecordType";

test("drops the currency mark when a no-rate receipt is saved domestically", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee, transact);
  await deliver(services, transact, attachmentId, { status: "read", reading: eurReading() });

  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    foreign: null,
    receiptTotal: { minor: 18_000n, currency: "EUR" },
    filledFromReceipt: ["merchant", "spend_date", "currency"],
    total: null,
    lines: [],
  });

  const changed = await services.expenses.changeExpense(employee.ctx, {
    expenseId,
    spendDate: "2026-12-08",
    merchant: "Hotel",
    description: null,
    lines: [
      {
        categoryId: await categoryId(services, "Meals"),
        description: null,
        amount: "153.00",
        vatRate: "standard_20",
      },
    ],
  });

  expect(changed.filledFromReceipt).not.toContain("currency");
  expect(changed.filledFromReceipt).toContain("merchant");
  expect(changed.filledFromReceipt).toContain("spend_date");
  expect(changed.foreign).toBeNull();
});

type Services = ReturnType<typeof expensesServices>;
type Employee = Awaited<ReturnType<typeof expensesEmployee>>;
type ReceiptReadingPatch = Partial<ReceiptReading>;

interface FakeFilesOptions {
  queue?: boolean;
  available?: boolean;
}

const UNREAD = { unread: "missing" } as const;

const UNREAD_FIELDS: ReceiptReading = {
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

function fakeFiles({ queue = true, available = true }: FakeFilesOptions = {}) {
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

function servicesWith(orm: Orm, options: FakeFilesOptions = {}) {
  const { files, reads } = fakeFiles(options);
  return { services: expensesServices(orm, undefined, { files }), reads };
}

function field(value: string, confidence = 0.8) {
  return { value, confidence };
}

function reading(overrides: ReceiptReadingPatch = {}): ReceiptReading {
  return { ...UNREAD_FIELDS, ...overrides };
}

function eurReading(): ReceiptReading {
  return reading({
    merchant: field("Hotel"),
    date: field("2026-12-08"),
    total: field("180.00"),
    currency: field("EUR"),
  });
}

function attach(services: Services, transact: Transact, ctx: SecurityContext, expenseId: string) {
  return transact((tx) =>
    services.records.trusted(tx).addAttachment(ctx, {
      recordType: EXPENSE_RECORD_TYPE,
      recordId: expenseId,
      name: "receipt.txt",
      bytes: Buffer.from("receipt"),
    }),
  );
}

async function preparedScan(services: Services, employee: Employee, transact: Transact) {
  const expense = await services.expenses.prepareReceipt(employee.ctx);
  const attachment = await attach(services, transact, employee.ctx, expense.id);
  await services.expenses.syncReceipt(employee.ctx, {
    expenseId: expense.id,
    attachmentId: attachment.id,
    removed: false,
  });
  return { expenseId: expense.id, attachmentId: attachment.id };
}

function deliver(
  services: Services,
  transact: Transact,
  attachmentId: string,
  result: ReceiptReadResult,
) {
  return transact((tx) => services.expenses.applyReceiptRead(tx, { attachmentId, ...result }));
}

function expenseOf(services: Services, ctx: SecurityContext, expenseId: string) {
  return services.expenses
    .readExpenses(ctx, [expenseId])
    .then((expenses) => expenses.get(expenseId)!);
}
