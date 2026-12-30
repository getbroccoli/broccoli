import type { ReceiptReading } from "@getbroccoli/sdk/files";

import {
  categoryId,
  expect,
  expensesEmployee,
  test,
  deliver,
  expenseOf,
  field,
  preparedScan,
  servicesWith,
  UNREAD_FIELDS,
} from "#test/support";

test("drops the currency mark when a no-rate receipt is saved domestically", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);
  await deliver(services, transact, attachmentId, { status: "read", reading: eurReading() });

  expect(await expenseOf(services, employee.ctx, expenseId)).toMatchObject({
    foreign: null,
    receiptTotal: { minor: 18_000n, currency: "EUR" },
    filledFromReceipt: ["merchant", "spend_date", "total", "currency"],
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
  expect(changed).toMatchObject({
    total: { minor: 15_300n, currency: "GBP" },
    foreign: null,
    unconverted: null,
  });
});

type ReceiptReadingPatch = Partial<ReceiptReading>;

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
