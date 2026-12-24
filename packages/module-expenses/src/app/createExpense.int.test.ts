import { addDays, todayInLondon } from "@getbroccoli/sdk/dates";

import {
  actingAs,
  ADMIN,
  categoryId,
  expect,
  expensesAgent,
  expensesEmployee,
  expensesServices,
  mealInput,
  recordMeal,
  registeredProfiles,
  test,
} from "#test/support";

import { EXPENSE_RECORD_TYPE } from "./expenseRecordType";

test("refuses a read-only agent that records an expense", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { agent } = await expensesAgent(orm, seed, ["broccoli:read"]);

  await expect(recordMeal(services, agent)).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("only the person themselves may record their expenses", async ({ orm, seed }) => {
  const { expenses } = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const acting = actingAs(orm, {
    actor: ADMIN,
    employeeId: employee.id,
    definitions: registeredProfiles(),
  });

  expect(await expenses.canRecord(employee.ctx)).toBe(true);
  expect(await expenses.canRecord(acting)).toBe(false);
  expect(await expenses.canRecord(ADMIN)).toBe(false);
});

test.for([
  { spend: "pounds", foreign: undefined, line: { amount: "50.00" } },
  {
    spend: "euros",
    foreign: { currency: "EUR", source: "entered_rate", rate: "0.8000" },
    line: { original: "50.00" },
  },
] as const)(
  "records no VAT on $spend once the company is not VAT registered",
  async ({ foreign, line }, { orm, seed }) => {
    const services = expensesServices(orm);
    const employee = await expensesEmployee(orm, seed);
    await services.settings.update(ADMIN, {
      vatRegistered: false,
      receiptRequiredAbove: "10.00",
      maxSpendAgeDays: 90,
    });
    const meals = await categoryId(services, "Meals");

    const expense = await services.expenses.createExpense(employee.ctx, {
      spendDate: "2026-12-08",
      merchant: "Dinner",
      description: null,
      foreign,
      lines: [{ categoryId: meals, description: null, vatRate: "standard_20", ...line }],
    });

    expect(expense.vat).toMatchObject({ minor: 0n });
    expect(expense.lines).toMatchObject([{ vatRate: "no_vat", vat: { minor: 0n } }]);
  },
);

test("records an expense of two lines with the VAT each holds", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);

  const expense = await services.expenses.createExpense(employee.ctx, {
    spendDate: "2026-12-10",
    merchant: "Premier Inn",
    description: "Leeds client visit",
    lines: [
      {
        categoryId: await categoryId(services, "Accommodation"),
        description: "One night",
        amount: "180.00",
        vatRate: "standard_20",
      },
      {
        categoryId: await categoryId(services, "Meals"),
        description: null,
        amount: "6.40",
        vatRate: "zero_rated",
      },
    ],
  });

  expect(expense).toMatchObject({
    employeeId: employee.id,
    status: "not_claimed",
    shared: "false",
    total: { minor: 18640n, currency: "GBP" },
    vat: { minor: 3000n, currency: "GBP" },
    lines: [
      { position: 1, amount: { minor: 18000n }, vat: { minor: 3000n } },
      { position: 2, amount: { minor: 640n }, vat: { minor: 0n } },
    ],
  });
});

test("names a retired category and says to choose another one", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const training = (await services.categories.listCategories(ADMIN)).find(
    ({ name }) => name === "Training",
  )!;
  await services.categories.changeCategory(ADMIN, { ...training, active: false });

  await expect(
    services.expenses.createExpense(employee.ctx, {
      spendDate: "2026-12-10",
      merchant: "Udemy",
      description: null,
      lines: [{ categoryId: training.id, description: null, amount: "20.00", vatRate: "no_vat" }],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "Training can no longer be used. Choose another category.",
  });
});

test("refuses an amount that is not money", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);

  await expect(recordMeal(services, employee.ctx, { amount: "twelve" })).rejects.toMatchObject({
    code: "INVALID_INPUT",
  });
});

test("refuses a spend date after today in London", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);

  await expect(
    services.expenses.createExpense(employee.ctx, {
      spendDate: addDays(todayInLondon(), 1),
      merchant: "Pret",
      description: null,
      lines: [
        {
          categoryId: await categoryId(services, "Meals"),
          description: null,
          amount: "9.75",
          vatRate: "standard_20",
        },
      ],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "spendDate", code: "in_future" }],
  });
});

test("refuses a spend date the calendar does not have", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);

  for (const spendDate of ["2026-02-30", "0000-01-01"]) {
    const input = await mealInput(services, spendDate);
    await expect(services.expenses.createExpense(employee.ctx, input)).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "spendDate", code: "invalid" }],
    });
  }
});

test("an expense not yet claimed is read only by its employee", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const colleague = await expensesEmployee(orm, seed);
  const expense = await recordMeal(services, employee.ctx);

  const read = async (ctx: typeof ADMIN) => [
    ...(await services.expenses.readExpenses(ctx, [expense.id])).keys(),
  ];

  expect(await read(employee.ctx)).toEqual([expense.id]);
  expect(await read(colleague.ctx)).toEqual([]);
  expect(await read(ADMIN)).toEqual([]);
});

test("lists the employee's own expenses, newest spend first", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const colleague = await expensesEmployee(orm, seed);
  await recordMeal(services, employee.ctx, { merchant: "Pret" });
  await recordMeal(services, employee.ctx, { merchant: "Itsu" });
  await recordMeal(services, colleague.ctx, { merchant: "Leon" });

  const listed = await services.expenses.listOwnExpenses(employee.ctx, {});

  expect(listed.edges.map(({ node }) => node.merchant)).toEqual(["Itsu", "Pret"]);
});

test("writes one history line when an expense is recorded", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const expense = await recordMeal(services, employee.ctx, { receipt: false });

  const history = await services.records.readHistory(
    employee.ctx,
    EXPENSE_RECORD_TYPE,
    expense.id,
    {},
  );

  expect(history.edges.map(({ node }) => node.operation)).toEqual(["CREATED"]);
});
