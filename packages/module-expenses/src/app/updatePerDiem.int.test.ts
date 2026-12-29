import { expect, expenseOf, expensesEmployee, expensesServices, test } from "#test/support";

test("updating a trip replaces its periods and stored prices", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const expense = await services.expenses.createPerDiem(employee.ctx, {
    description: null,
    leaveAt: "2026-12-08T06:10",
    returnAt: "2026-12-10T06:10",
    placeId: null,
    meals: [],
  });
  expect(expense.lines).toHaveLength(2);

  const updated = await services.expenses.updatePerDiem(employee.ctx, {
    id: expense.id,
    description: "Shorter visit",
    leaveAt: "2026-12-09T07:30",
    returnAt: "2026-12-09T21:15",
    placeId: null,
    meals: ["lunch"],
  });

  expect(updated).toMatchObject({
    spendDate: "2026-12-09",
    description: "Shorter visit",
    total: { minor: 2000n, currency: "GBP" },
    perDiem: {
      leaveAt: "2026-12-09T07:30",
      returnAt: "2026-12-09T21:15",
      placeId: null,
      meals: ["lunch"],
    },
    lines: [{ amount: { minor: 2000n, currency: "GBP" }, meals: ["lunch"] }],
  });
  expect(await expenseOf(services, employee.ctx, expense.id)).toEqual(updated);
});

test("refuses to change a claimed per diem", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const expense = await services.expenses.createPerDiem(employee.ctx, {
    description: null,
    leaveAt: "2026-12-08T07:30",
    returnAt: "2026-12-08T21:15",
    placeId: null,
    meals: [],
  });
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [expense.id], title: null });
  const claimed = await expenseOf(services, employee.ctx, expense.id);

  await expect(
    services.expenses.updatePerDiem(employee.ctx, {
      id: expense.id,
      description: "Changed visit",
      leaveAt: "2026-12-08T06:00",
      returnAt: "2026-12-08T21:15",
      placeId: null,
      meals: ["lunch"],
    }),
  ).rejects.toMatchObject({ code: "CONFLICT" });

  expect(await expenseOf(services, employee.ctx, expense.id)).toEqual(claimed);
});

test("quotes a saved trip in its own currency after the company changed its own", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const trip = {
    description: null,
    leaveAt: "2026-12-08T06:10",
    returnAt: "2026-12-09T06:10",
    placeId: null,
    meals: [],
  };
  const saved = await services.expenses.createPerDiem(employee.ctx, trip);
  const inEuros = expensesServices(orm, undefined, { currency: "EUR" });

  const quote = await inEuros.expenses.perDiemQuote(employee.ctx, { ...trip, expenseId: saved.id });

  expect(quote.total).toEqual(saved.total);
});
