import type { Files, ReceiptReadResult, ReceiptReading } from "@getbroccoli/sdk/files";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  categoryId,
  decideAll,
  expect,
  expensesEmployee,
  expensesServices,
  expensesTeam,
  recordMeal,
  test,
} from "#test/support";

import { EXPENSE_RECORD_TYPE } from "./expenseRecordType";

test("clears the fields a removed scanned attachment filled", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await filledReceipt(services, employee, transact);

  const removed = await services.expenses.syncReceipt(employee.ctx, {
    expenseId,
    attachmentId,
    removed: true,
  });

  expect(removed).toMatchObject({
    merchant: null,
    spendDate: null,
    total: null,
    vat: null,
    lines: [],
    foreign: null,
    receiptTotal: null,
    filledFromReceipt: [],
    readingReceipt: false,
  });
});

test("queues the replacement attachment after a scanned attachment is removed", async ({
  orm,
  seed,
  transact,
}) => {
  const { services, reads } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await filledReceipt(services, employee, transact);
  await services.expenses.syncReceipt(employee.ctx, { expenseId, attachmentId, removed: true });
  const replacement = await attach(services, transact, employee.ctx, expenseId);

  const synced = await services.expenses.syncReceipt(employee.ctx, {
    expenseId,
    attachmentId: replacement.id,
    removed: false,
  });

  expect(reads).toHaveLength(2);
  expect(reads[1]?.attachmentId).toBe(replacement.id);
  expect(synced.readingReceipt).toBe(true);
});

test("keeps a merchant the person changed when their receipt is removed", async ({
  orm,
  seed,
  transact,
}) => {
  const { services, reads } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await filledReceipt(services, employee, transact);
  const changed = await changePret(services, employee.ctx, expenseId, { merchant: "Typed Cafe" });

  expect(changed.filledFromReceipt).not.toContain("merchant");
  const removed = await services.expenses.syncReceipt(employee.ctx, {
    expenseId,
    attachmentId,
    removed: true,
  });
  expect(removed.merchant).toBe("Typed Cafe");
  const replacement = await attach(services, transact, employee.ctx, expenseId);
  await services.expenses.syncReceipt(employee.ctx, {
    expenseId,
    attachmentId: replacement.id,
    removed: false,
  });
  expect(reads).toHaveLength(1);
});

test.for(["submitted", "approved"] as const)(
  "refuses to sync a receipt onto an expense %s in its claim",
  async (decision, { orm, seed, transact }) => {
    const { services, reads } = servicesWith(orm);
    const { employee, expenseId } = await claimedMeal(services, orm, seed, decision);
    const attachment = await attach(services, transact, employee.ctx, expenseId);

    await expect(
      services.expenses.syncReceipt(employee.ctx, {
        expenseId,
        attachmentId: attachment.id,
        removed: false,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(reads).toEqual([]);
    expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
      readingReceipt: false,
      filledFromReceipt: [],
    });
  },
);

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

type Seed = Parameters<typeof expensesEmployee>[1];

async function claimedMeal(
  services: Services,
  orm: Orm,
  seed: Seed,
  decision: "submitted" | "approved",
) {
  const { employee, manager } = await expensesTeam(orm, seed);
  const meal = await recordMeal(services, employee.ctx);
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [meal.id], title: null });
  if (decision === "approved") await approveClaim(services, manager.ctx);
  return { employee, expenseId: meal.id };
}

async function approveClaim(services: Services, managerCtx: SecurityContext) {
  const [task] = (await services.tasks.listMyTasks(managerCtx)).needsYou;
  await services.tasks.markDone(managerCtx, task!.id, {
    result: { items: decideAll(1, "approved"), comment: null },
  });
}
