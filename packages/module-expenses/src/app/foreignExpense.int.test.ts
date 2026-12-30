import { type Orm, sql } from "@getbroccoli/sdk/db";

import {
  ADMIN,
  categoryId,
  expect,
  expensesEmployee,
  expensesServices,
  recordMeal,
  recordMileage,
  test,
} from "#test/support";

test("converts a €50 foreign dinner at the ECB daily rate and claims it in pounds", async ({
  orm,
  seed,
}) => {
  const { services, employee } = await setUp(orm, seed, [["GBP", "0.8624000000"]]);

  const expense = await recordForeign(services, employee, {
    foreign: { currency: "EUR", source: "ecb_daily" },
  });

  expect(expense).toMatchObject({
    total: { minor: 4312n, currency: "GBP" },
    vat: { minor: 719n, currency: "GBP" },
    foreign: {
      currency: "EUR",
      total: { minor: 5000n, currency: "EUR" },
      rate: "0.8624000000",
      rateDate: "2026-12-08",
      source: "ecb_daily",
      flag: null,
    },
    lines: [{ amount: { minor: 4312n }, original: { minor: 5000n, currency: "EUR" } }],
  });
  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [expense.id],
    title: null,
  });
  expect(claim.total).toEqual({ minor: 4312n, currency: "GBP" });
});

test("converts two euro lines at the ECB daily rate and totals them in pounds", async ({
  orm,
  seed,
}) => {
  const { services, employee } = await setUp(orm, seed, [["GBP", "0.8624000000"]]);

  const expense = await recordForeign(services, employee, {
    foreign: { currency: "EUR", source: "ecb_daily" },
    lines: [{ original: "150.00" }, { original: "30.00" }],
  });

  expect(expense).toMatchObject({
    total: { minor: 15523n },
    foreign: { total: { minor: 18000n } },
    lines: [
      { amount: { minor: 12936n }, original: { minor: 15000n, currency: "EUR" } },
      { amount: { minor: 2587n }, original: { minor: 3000n, currency: "EUR" } },
    ],
  });
});

test("converts a zero-decimal JPY line at the euro cross rate", async ({ orm, seed }) => {
  const rates: RateSeed[] = [
    ["JPY", "100.0000000000"],
    ["GBP", "0.5000000000"],
  ];
  const { services, employee } = await setUp(orm, seed, rates);

  const expense = await recordForeign(services, employee, {
    foreign: { currency: "JPY", source: "ecb_daily" },
    lines: [{ original: "1500" }],
  });

  expect(expense).toMatchObject({ total: { minor: 750n }, lines: [{ amount: { minor: 750n } }] });
});

test("uses a typed rate when the ECB has no row", async ({ orm, seed }) => {
  const { services, employee } = await setUp(orm, seed);

  const expense = await recordForeign(services, employee, {
    foreign: { currency: "EUR", source: "entered_rate", rate: "0.8000" },
  });

  expect(expense).toMatchObject({
    total: { minor: 4000n },
    foreign: { rate: "0.8000000000", rateDate: "2026-12-08", source: "entered_rate", flag: null },
  });
});

test("pays back exactly the card statement total when the ECB has no row", async ({
  orm,
  seed,
}) => {
  const { services, employee } = await setUp(orm, seed);

  const expense = await recordForeign(services, employee, {
    foreign: { currency: "EUR", source: "card_statement", chargedTotal: "40.00" },
    lines: [{ original: "16.67" }, { original: "16.67" }, { original: "16.66" }],
  });

  expect(expense).toMatchObject({
    total: { minor: 4000n },
    foreign: { rate: "0.8000000000", source: "card_statement", flag: null },
  });
});

test("refuses an ECB daily expense when the rate is missing", async ({ orm, seed }) => {
  const { services, employee } = await setUp(orm, seed);

  await expect(
    recordForeign(services, employee, { foreign: { currency: "EUR", source: "ecb_daily" } }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "rate", code: "unavailable" }],
  });
});

test("keeps the converted total when the new date has no rate", async ({ orm, seed }) => {
  const { services, employee } = await setUp(orm, seed, [["GBP", "0.8624000000"]]);
  const expense = await recordForeign(services, employee, {
    foreign: { currency: "EUR", source: "ecb_daily" },
  });

  await expect(
    services.expenses.changeExpense(employee.ctx, {
      expenseId: expense.id,
      spendDate: "2026-11-20",
      merchant: "Dinner",
      description: null,
      foreign: { currency: "EUR", source: "ecb_daily" },
      lines: [
        {
          categoryId: await categoryId(services, "Meals"),
          description: null,
          original: "50.00",
          vatRate: "standard_20",
        },
      ],
    }),
  ).rejects.toMatchObject({ fieldErrors: [{ field: "rate", code: "unavailable" }] });
  const stored = (await services.expenses.readExpenses(employee.ctx, [expense.id])).get(expense.id);
  expect(stored).toMatchObject({
    spendDate: "2026-12-08",
    total: { minor: 4312n, currency: "GBP" },
  });
});

test("does not flag a card charge within the default 5% tolerance and claims it", async ({
  orm,
  seed,
}) => {
  const { services, employee } = await setUp(orm, seed, [["GBP", "0.8624000000"]]);

  const expense = await recordForeign(services, employee, {
    foreign: { currency: "EUR", source: "card_statement", chargedTotal: "160.74" },
    lines: [{ original: "180.00" }],
  });

  expect(expense).toMatchObject({
    total: { minor: 16074n },
    foreign: { rate: "0.8930000000", source: "card_statement", flag: null },
  });
  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [expense.id],
    title: null,
  });
  expect(claim.total).toEqual({ minor: 16074n, currency: "GBP" });
});

test("flags a card charge outside a lowered 2% tolerance and still pays it", async ({
  orm,
  seed,
}) => {
  const { services, employee } = await setUp(orm, seed, [["GBP", "0.8624000000"]]);
  await services.expenses.updateExpenseSettings(ADMIN, { foreignRateTolerancePercent: 2 });

  const expense = await recordForeign(services, employee, {
    foreign: { currency: "EUR", source: "card_statement", chargedTotal: "160.74" },
    lines: [{ original: "180.00" }],
  });

  expect(expense).toMatchObject({
    total: { minor: 16074n },
    foreign: { flag: "differs_from_reference" },
  });
});

test("does not flag a typed rate even when it differs from the ECB rate", async ({ orm, seed }) => {
  const { services, employee } = await setUp(orm, seed, [["GBP", "0.8624000000"]]);
  await services.expenses.updateExpenseSettings(ADMIN, { foreignRateTolerancePercent: 2 });

  const expense = await recordForeign(services, employee, {
    foreign: { currency: "EUR", source: "entered_rate", rate: "0.8930" },
    lines: [{ original: "180.00" }],
  });

  expect(expense).toMatchObject({ total: { minor: 16074n }, foreign: { flag: null } });
});

test("refuses a foreign line with both an amount and an original amount", async ({ orm, seed }) => {
  const { services, employee } = await setUp(orm, seed, [["GBP", "0.8624000000"]]);

  await expect(
    recordForeign(services, employee, {
      foreign: { currency: "EUR", source: "ecb_daily" },
      lines: [{ amount: "43.12", original: "50.00" }],
    }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
});

test("refuses a foreign line with neither an amount nor an original amount", async ({
  orm,
  seed,
}) => {
  const { services, employee } = await setUp(orm, seed, [["GBP", "0.8624000000"]]);

  await expect(
    recordForeign(services, employee, {
      foreign: { currency: "EUR", source: "ecb_daily" },
      lines: [{}],
    }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
});

test("refuses a foreign expense in the company currency", async ({ orm, seed }) => {
  const { services, employee } = await setUp(orm, seed);

  await expect(
    recordForeign(services, employee, { foreign: { currency: "GBP", source: "ecb_daily" } }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
});

test("records a mileage expense with no foreign amount or original", async ({ orm, seed }) => {
  const { services, employee } = await setUp(orm, seed);

  const journey = await recordMileage(services, employee.ctx);

  expect(journey).toMatchObject({ foreign: null, lines: [{ original: null }] });
});

test("records a domestic meal with no foreign amount or original", async ({ orm, seed }) => {
  const { services, employee } = await setUp(orm, seed);

  const expense = await recordMeal(services, employee.ctx);

  expect(expense).toMatchObject({
    total: { minor: 3000n, currency: "GBP" },
    foreign: null,
    lines: [{ original: null }],
  });
});

test("refuses to change a submitted foreign dinner", async ({ orm, seed }) => {
  const { services, employee } = await setUp(orm, seed, [["GBP", "0.8624000000"]]);
  const meals = await categoryId(services, "Meals");
  const expense = await recordForeign(services, employee, {
    foreign: { currency: "EUR", source: "ecb_daily" },
  });
  await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [expense.id],
    title: null,
  });

  await expect(
    services.expenses.changeExpense(employee.ctx, {
      expenseId: expense.id,
      spendDate: "2026-12-08",
      merchant: "Dinner",
      description: null,
      foreign: { currency: "EUR", source: "ecb_daily" },
      lines: [{ categoryId: meals, description: null, original: "50.00", vatRate: "standard_20" }],
    }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
});

test("starts the foreign tolerance at 5 for an employee", async ({ orm, seed }) => {
  const { services, employee } = await setUp(orm, seed);

  expect(await services.expenses.readExpenseSettings(employee.ctx)).toEqual({
    foreignRateTolerancePercent: 5,
  });
});

test("forbids an employee changing the foreign tolerance", async ({ orm, seed }) => {
  const { services, employee } = await setUp(orm, seed);

  await expect(
    services.expenses.updateExpenseSettings(employee.ctx, { foreignRateTolerancePercent: 2 }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await services.expenses.readExpenseSettings(employee.ctx)).toEqual({
    foreignRateTolerancePercent: 5,
  });
});

test("refuses a foreign tolerance above 100", async ({ orm }) => {
  const services = expensesServices(orm);

  await expect(
    services.expenses.updateExpenseSettings(ADMIN, { foreignRateTolerancePercent: 101 }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
});

test("stores the foreign tolerance an admin saves for an employee to read", async ({
  orm,
  seed,
}) => {
  const { services, employee } = await setUp(orm, seed);

  await services.expenses.updateExpenseSettings(ADMIN, { foreignRateTolerancePercent: 2 });

  expect(await services.expenses.readExpenseSettings(employee.ctx)).toEqual({
    foreignRateTolerancePercent: 2,
  });
});

test("accepts the foreign tolerance bounds of 0 and 100", async ({ orm }) => {
  const services = expensesServices(orm);

  await expect(
    services.expenses.updateExpenseSettings(ADMIN, { foreignRateTolerancePercent: 0 }),
  ).resolves.toBeUndefined();
  await expect(
    services.expenses.updateExpenseSettings(ADMIN, { foreignRateTolerancePercent: 100 }),
  ).resolves.toBeUndefined();
});

type Services = ReturnType<typeof expensesServices>;
type Employee = Awaited<ReturnType<typeof expensesEmployee>>;
type Seed = Parameters<typeof expensesEmployee>[1];
type ExpenseInput = Parameters<Services["expenses"]["createExpense"]>[1];
type LineFields = Partial<ExpenseInput["lines"][number]>;
type RateSeed = readonly [currency: string, perEur: string];

async function setUp(orm: Orm, seed: Seed, rates: readonly RateSeed[] = []) {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  // These tests are about the rate. A dinner is over the default £0 receipt rule.
  await services.settings.update(ADMIN, {
    vatRegistered: true,
    receiptRequiredAbove: "100000.00",
    maxSpendAgeDays: 90,
  });
  for (const [currency, perEur] of rates) {
    const date = "2026-12-08";
    await orm.execute(
      sql`insert into exchange_rates (currency, date, per_eur) values (${currency}, ${date}, ${perEur})`,
    );
  }
  return { services, employee };
}

async function recordForeign(
  services: Services,
  employee: Employee,
  {
    lines = [{ original: "50.00" }],
    foreign,
    spendDate = "2026-12-08",
    merchant = "Dinner",
  }: {
    lines?: readonly LineFields[];
    foreign: ExpenseInput["foreign"];
    spendDate?: string;
    merchant?: string;
  },
) {
  const meals = await categoryId(services, "Meals");
  return services.expenses.createExpense(employee.ctx, {
    spendDate,
    merchant,
    description: null,
    foreign,
    lines: lines.map((line) => {
      const { description, vatRate, ...amounts } = line;
      return {
        categoryId: meals,
        description: description ?? null,
        vatRate: vatRate ?? "standard_20",
        ...amounts,
      };
    }),
  });
}
