import {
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
