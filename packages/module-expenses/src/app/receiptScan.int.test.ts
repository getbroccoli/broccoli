import type { Files } from "@getbroccoli/sdk/files";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  ADMIN,
  expect,
  expensesEmployee,
  expensesServices,
  recordMeal,
  recordMileage,
  test,
} from "#test/support";

import { EXPENSE_RECORD_TYPE } from "./expenseRecordType";

test("prepares an empty receipt to be filled by a scan", async ({ orm, seed }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);

  const expense = await services.expenses.prepareReceipt(employee.ctx);

  expect(expense).toMatchObject({
    employeeId: employee.id,
    kind: "receipt",
    status: "not_claimed",
    shared: "false",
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

test("records one CREATED history line for a prepared receipt", async ({ orm, seed }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const receipt = await services.expenses.prepareReceipt(employee.ctx);

  const history = await services.expenses.readHistory(employee.ctx, receipt.id, {});

  expect(history.edges.map(({ node }) => [node.operation, node.changes])).toEqual([
    ["CREATED", []],
  ]);
});

test("queues a scan with the attachment and the active category names", async ({
  orm,
  seed,
  transact,
}) => {
  const { services, reads } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee, transact);

  expect(reads).toEqual([
    {
      attachmentId,
      categoryNames: [
        "Accommodation",
        "Client entertainment",
        "Equipment",
        "Meals",
        "Office supplies",
        "Other",
        "Phone and internet",
        "Subsistence",
        "Training",
        "Travel",
      ],
    },
  ]);
  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    readingReceipt: true,
  });
});

test("leaves a retired category out of the scan's category names", async ({
  orm,
  seed,
  transact,
}) => {
  const { services, reads } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const training = (await services.categories.listCategories(ADMIN)).find(
    ({ name }) => name === "Training",
  )!;
  await services.categories.changeCategory(ADMIN, { ...training, active: false });

  await preparedScan(services, employee, transact);

  expect(reads[0]?.categoryNames).not.toContain("Training");
});

test("takes only the first 100 active category names for the scan", async ({
  orm,
  seed,
  transact,
}) => {
  const { services, reads } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  for (let index = 0; index < 95; index += 1) {
    await services.categories.addCategory(ADMIN, { name: `Extra ${index}`, ledgerCode: null });
  }

  await preparedScan(services, employee, transact);

  expect(reads[0]?.categoryNames).toHaveLength(100);
});

test("stores no scan when reading queues nothing", async ({ orm, seed, transact }) => {
  const { services, reads } = servicesWith(orm, { queue: false });
  const employee = await expensesEmployee(orm, seed);

  const { expenseId } = await preparedScan(services, employee, transact);

  expect(reads).toHaveLength(1);
  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    readingReceipt: false,
  });
});

test("never queues a scan for a mileage expense", async ({ orm, seed, transact }) => {
  const { services, reads } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const mileage = await recordMileage(services, employee.ctx);
  const attachment = await attach(services, transact, employee.ctx, mileage.id);

  const synced = await services.expenses.syncReceipt(employee.ctx, {
    expenseId: mileage.id,
    attachmentId: attachment.id,
    removed: false,
  });

  expect(reads).toEqual([]);
  expect(synced).toMatchObject({ id: mileage.id, kind: "mileage", readingReceipt: false });
});

test("queues one scan while a scan on the expense is pending", async ({ orm, seed, transact }) => {
  const { services, reads } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId } = await preparedScan(services, employee, transact);
  const second = await attach(services, transact, employee.ctx, expenseId);

  await services.expenses.syncReceipt(employee.ctx, {
    expenseId,
    attachmentId: second.id,
    removed: false,
  });

  expect(reads).toHaveLength(1);
  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    readingReceipt: true,
  });
});

test("does not queue a scan for an expense that already has fields", async ({
  orm,
  seed,
  transact,
}) => {
  const { services, reads } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const meal = await recordMeal(services, employee.ctx);
  const attachment = await attach(services, transact, employee.ctx, meal.id);

  const synced = await services.expenses.syncReceipt(employee.ctx, {
    expenseId: meal.id,
    attachmentId: attachment.id,
    removed: false,
  });

  expect(reads).toEqual([]);
  expect(synced).toMatchObject({ id: meal.id, readingReceipt: false });
});

test("refuses to sync another employee's receipt", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const colleague = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee, transact);

  await expect(
    services.expenses.syncReceipt(colleague.ctx, {
      expenseId,
      attachmentId,
      removed: false,
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("refuses an attachment that is not on the expense", async ({ orm, seed, transact }) => {
  const { services, reads } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const first = await preparedScan(services, employee, transact);
  const other = await services.expenses.prepareReceipt(employee.ctx);

  await expect(
    services.expenses.syncReceipt(employee.ctx, {
      expenseId: other.id,
      attachmentId: first.attachmentId,
      removed: false,
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
  expect(reads).toHaveLength(1);
});

test("lists a draft by its creation day and accepts its cursor as after", async ({ orm, seed }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const draft = await services.expenses.prepareReceipt(employee.ctx);
  const meal = await recordMeal(services, employee.ctx, { spendDate: "2026-12-07" });

  const listed = await services.expenses.listOwnExpenses(employee.ctx, {});
  const after = await services.expenses.listOwnExpenses(employee.ctx, {
    after: listed.edges[0]!.cursor,
  });

  expect(listed.edges.map(({ node }) => node.id)).toEqual([draft.id, meal.id]);
  expect(after.edges.map(({ node }) => node.id)).toEqual([meal.id]);
});

test("prepares and returns an unfilled receipt when reading is unavailable", async ({
  orm,
  seed,
  transact,
}) => {
  const { services, reads } = servicesWith(orm, { available: false });
  const employee = await expensesEmployee(orm, seed);

  const receipt = await services.expenses.prepareReceipt(employee.ctx);
  const attachment = await attach(services, transact, employee.ctx, receipt.id);
  const synced = await services.expenses.syncReceipt(employee.ctx, {
    expenseId: receipt.id,
    attachmentId: attachment.id,
    removed: false,
  });

  expect(receipt).toMatchObject({
    merchant: null,
    spendDate: null,
    total: null,
    lines: [],
    readingReceipt: false,
  });
  expect(reads).toEqual([]);
  expect(synced).toMatchObject({ id: receipt.id, readingReceipt: false, lines: [] });
});

type Services = ReturnType<typeof expensesServices>;
type Employee = Awaited<ReturnType<typeof expensesEmployee>>;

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

function expenseOf(services: Services, ctx: SecurityContext, expenseId: string) {
  return services.expenses
    .readExpenses(ctx, [expenseId])
    .then((expenses) => expenses.get(expenseId)!);
}
