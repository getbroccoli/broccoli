import {
  categoryId,
  expect,
  expensesEmployee,
  expensesServices,
  recordMeal,
  test,
} from "#test/support";

test("changes the lines of an expense not yet claimed", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const expense = await recordMeal(services, employee.ctx);

  const changed = await services.expenses.changeExpense(employee.ctx, {
    expenseId: expense.id,
    spendDate: "2026-12-11",
    merchant: "Pret A Manger",
    description: "Team lunch",
    lines: [
      {
        categoryId: await categoryId(services, "Meals"),
        description: null,
        amount: "35.00",
        vatRate: "standard_20",
      },
      {
        categoryId: await categoryId(services, "Travel"),
        description: "Taxi",
        amount: "12.50",
        vatRate: "no_vat",
      },
    ],
  });

  expect(changed).toMatchObject({
    spendDate: "2026-12-11",
    merchant: "Pret A Manger",
    total: { minor: 4750n },
    lines: [{ amount: { minor: 3500n } }, { amount: { minor: 1250n } }],
  });
});

test("refuses to change an expense waiting in a claim", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const expense = await recordMeal(services, employee.ctx);
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [expense.id], title: null });

  await expect(
    services.expenses.changeExpense(employee.ctx, {
      expenseId: expense.id,
      spendDate: expense.spendDate!,
      merchant: "Changed",
      description: null,
      lines: [
        {
          categoryId: expense.lines[0]!.categoryId!,
          description: null,
          amount: "1.00",
          vatRate: "no_vat",
        },
      ],
    }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
});

test("deletes an expense not yet claimed", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const expense = await recordMeal(services, employee.ctx);

  await services.expenses.deleteExpense(employee.ctx, expense.id);

  expect((await services.expenses.readExpenses(employee.ctx, [expense.id])).size).toBe(0);
});

test("refuses to delete an expense waiting in a claim", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const expense = await recordMeal(services, employee.ctx);
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [expense.id], title: null });

  await expect(services.expenses.deleteExpense(employee.ctx, expense.id)).rejects.toMatchObject({
    code: "CONFLICT",
  });
});

test("a colleague cannot delete someone's expense", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const colleague = await expensesEmployee(orm, seed);
  const expense = await recordMeal(services, employee.ctx);

  await expect(services.expenses.deleteExpense(colleague.ctx, expense.id)).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
});
