import type { Files, ReceiptReadResult, ReceiptReading } from "@getbroccoli/sdk/files";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  decideAll,
  expect,
  expensesAgent,
  expensesServices,
  expensesTeam,
  test,
} from "#test/support";

import { EXPENSE_RECORD_TYPE } from "./expenseRecordType";

test("refuses a read-only agent preparing a receipt", async ({ orm, seed }) => {
  const { services } = servicesWith(orm);
  const { agent } = await expensesAgent(orm, seed, ["broccoli:read"]);

  await expect(services.expenses.prepareReceipt(agent)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});

test("refuses a read-only agent syncing a receipt", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const { agent, person } = await expensesAgent(orm, seed, ["broccoli:read"]);
  const expense = await services.expenses.prepareReceipt(person);
  const attachment = await attach(services, transact, person, expense.id);

  await expect(
    services.expenses.syncReceipt(agent, {
      expenseId: expense.id,
      attachmentId: attachment.id,
      removed: false,
    }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await expenseOf(services, person, expense.id)).toMatchObject({
    readingReceipt: false,
  });
});

test("refuses a manager clearing a rejected report's scanned fields", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const { expenseId, attachmentId } = await filledReceipt(services, employee.ctx, transact);
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [expenseId], title: null });
  await rejectClaim(services, manager.ctx);

  await expect(
    services.expenses.syncReceipt(manager.ctx, { expenseId, attachmentId, removed: true }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    merchant: "Pret",
  });
});

type Services = ReturnType<typeof expensesServices>;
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

function pretReading(overrides: ReceiptReadingPatch = {}): ReceiptReading {
  return {
    ...UNREAD_FIELDS,
    merchant: field("Pret"),
    date: field("2026-12-08"),
    total: field("11.40"),
    currency: field("GBP"),
    vatRate: field("20"),
    categoryName: field("Meals"),
    ...overrides,
  };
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

async function preparedScan(services: Services, ctx: SecurityContext, transact: Transact) {
  const expense = await services.expenses.prepareReceipt(ctx);
  const attachment = await attach(services, transact, ctx, expense.id);
  await services.expenses.syncReceipt(ctx, {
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

async function filledReceipt(services: Services, ctx: SecurityContext, transact: Transact) {
  const { expenseId, attachmentId } = await preparedScan(services, ctx, transact);
  await deliver(services, transact, attachmentId, {
    status: "read",
    reading: pretReading(),
  });
  return { expenseId, attachmentId };
}

function expenseOf(services: Services, ctx: SecurityContext, expenseId: string) {
  return services.expenses
    .readExpenses(ctx, [expenseId])
    .then((expenses) => expenses.get(expenseId)!);
}

async function rejectClaim(services: Services, managerCtx: SecurityContext) {
  const [task] = (await services.tasks.listMyTasks(managerCtx)).needsYou;
  await services.tasks.markDone(managerCtx, task!.id, {
    result: { items: decideAll(1, "rejected", "Personal trip"), comment: null },
  });
}
