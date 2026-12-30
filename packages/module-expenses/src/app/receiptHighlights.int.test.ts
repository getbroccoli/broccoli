import type { ReceiptReading } from "@getbroccoli/sdk/files";
import { sql } from "@getbroccoli/sdk/db";

import {
  categoryId,
  deliver,
  expect,
  expenseOf,
  expensesEmployee,
  field,
  preparedScan,
  servicesWith,
  test,
  UNREAD_FIELDS,
} from "#test/support";

test("stores and returns receipt highlights with their attachment id", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);

  await deliver(services, transact, attachmentId, {
    status: "read",
    reading: {
      ...UNREAD_FIELDS,
      merchant: field("Cafe", 0.9),
      total: field("12.50", 0.9),
      highlights: [
        { field: "merchant", page: 0, box: [0.1, 0.05, 0.6, 0.1] },
        { field: "total", page: 1, box: [0.5, 0.8, 0.2, 0.05] },
      ],
    },
  });

  expect((await expenseOf(services, employee.ctx, expenseId)).receiptHighlights).toEqual([
    { attachmentId, field: "merchant", page: 0, box: [0.1, 0.05, 0.6, 0.1] },
    { attachmentId, field: "total", page: 1, box: [0.5, 0.8, 0.2, 0.05] },
  ]);
});

test("returns no highlights when the reading has none", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);

  await deliver(services, transact, attachmentId, { status: "read", reading: UNREAD_FIELDS });

  expect((await expenseOf(services, employee.ctx, expenseId)).receiptHighlights).toEqual([]);
});

test("boxes the lines the receipt's items made, by their position", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);

  await deliver(services, transact, attachmentId, { status: "read", reading: cafeReading() });

  expect((await expenseOf(services, employee.ctx, expenseId)).receiptHighlights).toEqual([
    { attachmentId, field: "total", page: 0, box: TOTAL_BOX },
    { attachmentId, field: "item", line: 1, page: 0, box: TEA_BOX },
    { attachmentId, field: "item", line: 2, page: 0, box: CAKE_BOX },
  ]);
});

test("drops the box of a changed line and keeps it after a change of category", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);
  await deliver(services, transact, attachmentId, { status: "read", reading: cafeReading() });

  const changed = await services.expenses.changeExpense(employee.ctx, {
    expenseId,
    spendDate: "2026-12-08",
    merchant: "Cafe",
    description: null,
    lines: [
      await line(services, { description: "Tea", amount: "3.10" }),
      await line(services, { description: "Cake", amount: "4.50", category: "Travel" }),
    ],
  });

  expect(changed.receiptHighlights.filter(({ field }) => field === "item")).toEqual([
    { attachmentId, field: "item", line: 2, page: 0, box: CAKE_BOX },
  ]);
});

test("keeps the boxes of a foreign receipt's lines at another rate", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  await orm.execute(
    sql`insert into exchange_rates (currency, date, per_eur) values (${"GBP"}, ${"2026-12-08"}, ${"0.8624000000"})`,
  );
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);
  await deliver(services, transact, attachmentId, {
    status: "read",
    reading: { ...cafeReading(), currency: field("EUR", 0.9) },
  });

  const changed = await services.expenses.changeExpense(employee.ctx, {
    expenseId,
    spendDate: "2026-12-08",
    merchant: "Cafe",
    description: null,
    lines: [
      await line(services, { description: "Tea", original: "3.00" }),
      await line(services, { description: "Cake", original: "4.50" }),
    ],
    foreign: { currency: "EUR", source: "entered_rate", rate: "0.9000" },
  });

  expect(changed.receiptHighlights.map(({ box }) => box)).toEqual([TOTAL_BOX, TEA_BOX, CAKE_BOX]);
});

type Box = [number, number, number, number];
const TOTAL_BOX: Box = [0.7, 0.8, 0.2, 0.05];
const TEA_BOX: Box = [0.1, 0.3, 0.8, 0.03];
const CAKE_BOX: Box = [0.1, 0.4, 0.8, 0.03];

/** A free item between two paid ones, each with its box. */
function cafeReading(): ReceiptReading {
  return {
    ...UNREAD_FIELDS,
    merchant: field("Cafe", 0.9),
    date: field("2026-12-08", 0.9),
    total: field("7.50", 0.9),
    currency: field("GBP", 0.9),
    items: {
      confidence: 0.9,
      value: [
        { description: "Tea", amount: "3.00" },
        { description: "Tap water", amount: "0.00" },
        { description: "Cake", amount: "4.50" },
      ],
    },
    highlights: [{ field: "total", page: 0, box: TOTAL_BOX }],
    itemHighlights: [
      { item: 0, page: 0, box: TEA_BOX },
      { item: 1, page: 0, box: [0.1, 0.35, 0.8, 0.03] },
      { item: 2, page: 0, box: CAKE_BOX },
    ],
  };
}

async function line(
  services: Parameters<typeof categoryId>[0],
  {
    category = "Meals",
    ...typed
  }: { description: string; amount?: string; original?: string; category?: string },
) {
  return {
    categoryId: await categoryId(services, category),
    vatRate: "no_vat" as const,
    ...typed,
  };
}
