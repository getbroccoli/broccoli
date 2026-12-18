import type { Files, ReceiptReadResult, ReceiptReading } from "@getbroccoli/sdk/files";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { categoryId, expect, expensesEmployee, expensesServices, test } from "#test/support";

import { EXPENSE_RECORD_TYPE } from "./expenseRecordType";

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

test("refuses to claim a receipt with no merchant, date or total", async ({ orm, seed }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const receipt = await services.expenses.prepareReceipt(employee.ctx);

  await expect(
    services.claims.claimExpenses(employee.ctx, { expenseIds: [receipt.id], title: null }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  expect(await expenseOf(services, employee.ctx, receipt.id)).toMatchObject({
    status: "not_claimed",
    shared: "false",
    claimId: null,
  });
});

test.for([
  { missing: "a merchant", reading: pretReading({ merchant: UNREAD }) },
  { missing: "a spend date", reading: pretReading({ date: UNREAD }) },
  { missing: "a total", reading: pretReading({ total: UNREAD, currency: UNREAD }) },
])(
  "refuses to claim a receipt missing $missing",
  async ({ reading: readingValue }, { orm, seed, transact }) => {
    const { services } = servicesWith(orm);
    const employee = await expensesEmployee(orm, seed);
    const { expenseId, attachmentId } = await preparedScan(services, employee, transact);
    await deliver(services, transact, attachmentId, { status: "read", reading: readingValue });

    await expect(
      services.claims.claimExpenses(employee.ctx, { expenseIds: [expenseId], title: null }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
      status: "not_claimed",
      claimId: null,
    });
  },
);

test("refuses to claim a receipt whose line has no category", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee, transact);
  await deliver(services, transact, attachmentId, {
    status: "read",
    reading: pretReading({ categoryName: UNREAD }),
  });

  await expect(
    services.claims.claimExpenses(employee.ctx, { expenseIds: [expenseId], title: null }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    status: "not_claimed",
    claimId: null,
  });
});

test("refuses to claim a complete receipt while its scan is pending", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId } = await preparedScan(services, employee, transact);
  await changePret(services, employee.ctx, expenseId, {});

  await expect(
    services.claims.claimExpenses(employee.ctx, { expenseIds: [expenseId], title: null }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    status: "not_claimed",
    claimId: null,
  });
});

test("claims a filled receipt with no pending scan", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId } = await filledReceipt(services, employee, transact);

  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [expenseId],
    title: null,
  });

  expect(claim).toMatchObject({ status: "submitted", total: { minor: 1_140n, currency: "GBP" } });
  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    status: "submitted",
    claimId: claim.id,
  });
});

test("keeps every mark when an edit saves the same values", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId } = await filledReceipt(services, employee, transact);

  const changed = await changePret(services, employee.ctx, expenseId, {});

  expect(changed.filledFromReceipt).toEqual(["merchant", "spend_date", "total", "vat", "category"]);
});

test("drops only the merchant mark when the merchant changes", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId } = await filledReceipt(services, employee, transact);

  const changed = await changePret(services, employee.ctx, expenseId, {
    merchant: "Pret A Manger",
  });

  expect(changed.filledFromReceipt).toEqual(["spend_date", "total", "vat", "category"]);
});

test.for([
  { case: "replaces the line", amount: "12.00" },
  { case: "splits the line", split: true },
] as const)(
  "drops total, VAT and category when an edit $case",
  async (input, { orm, seed, transact }) => {
    const { services } = servicesWith(orm);
    const employee = await expensesEmployee(orm, seed);
    const { expenseId } = await filledReceipt(services, employee, transact);
    const meals = await categoryId(services, "Meals");
    const lines = input.split
      ? [
          { categoryId: meals, description: null, amount: "6.00", vatRate: "standard_20" as const },
          { categoryId: meals, description: null, amount: "5.40", vatRate: "standard_20" as const },
        ]
      : [
          {
            categoryId: meals,
            description: null,
            amount: input.amount,
            vatRate: "standard_20" as const,
          },
        ];

    const changed = await services.expenses.changeExpense(employee.ctx, {
      expenseId,
      spendDate: "2026-12-08",
      merchant: "Pret",
      description: null,
      lines,
    });

    expect(changed.filledFromReceipt).toEqual(["merchant", "spend_date"]);
  },
);

type Services = ReturnType<typeof expensesServices>;
type Employee = Awaited<ReturnType<typeof expensesEmployee>>;
type ReceiptReadingPatch = Partial<ReceiptReading>;

interface FakeFilesOptions {
  queue?: boolean;
  available?: boolean;
}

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

function pretReading(overrides: ReceiptReadingPatch = {}): ReceiptReading {
  return reading({
    merchant: field("Pret"),
    date: field("2026-12-08"),
    total: field("11.40"),
    currency: field("GBP"),
    vatRate: field("20"),
    categoryName: field("Meals"),
    ...overrides,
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

async function filledReceipt(
  services: Services,
  employee: Employee,
  transact: Transact,
  overrides: ReceiptReadingPatch = {},
) {
  const { expenseId, attachmentId } = await preparedScan(services, employee, transact);
  await deliver(services, transact, attachmentId, {
    status: "read",
    reading: pretReading(overrides),
  });
  return { expenseId, attachmentId };
}

function expenseOf(services: Services, ctx: SecurityContext, expenseId: string) {
  return services.expenses
    .readExpenses(ctx, [expenseId])
    .then((expenses) => expenses.get(expenseId)!);
}

function changePret(
  services: Services,
  ctx: SecurityContext,
  expenseId: string,
  overrides: { merchant?: string },
) {
  return categoryId(services, "Meals").then((meals) =>
    services.expenses.changeExpense(ctx, {
      expenseId,
      spendDate: "2026-12-08",
      merchant: overrides.merchant ?? "Pret",
      description: null,
      lines: [{ categoryId: meals, description: null, amount: "11.40", vatRate: "standard_20" }],
    }),
  );
}
