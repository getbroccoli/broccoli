import { sql } from "@getbroccoli/sdk/db";

import { ADMIN, expect, expenseOf, expensesEmployee, expensesServices, test } from "#test/support";

test("stores a UK day trip, its priced line and the leave date as its spend date", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);

  const expense = await services.expenses.createPerDiem(employee.ctx, {
    description: "Client visit",
    leaveAt: "2026-12-08T07:30",
    returnAt: "2026-12-08T21:15",
    placeId: null,
    meals: ["lunch"],
  });

  expect(await expenseOf(services, employee.ctx, expense.id)).toMatchObject({
    kind: "per_diem",
    description: "Client visit",
    spendDate: "2026-12-08",
    total: { minor: 2000n, currency: "GBP" },
    perDiem: {
      leaveAt: "2026-12-08T07:30",
      returnAt: "2026-12-08T21:15",
      placeId: null,
      meals: ["lunch"],
    },
    lines: [
      {
        perDiemPlaceId: null,
        meals: ["lunch"],
        amount: { minor: 2000n, currency: "GBP" },
        original: null,
        taxable: { minor: 0n, currency: "GBP" },
        categoryId: null,
        vatRate: "no_vat",
      },
    ],
  });
});

test("converts every abroad period at the leave date's ECB rate and keeps the original EUR", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const paris = (await services.expenses.perDiemRates(employee.ctx, "Paris")).find(
    ({ city }) => city === "Paris",
  )!;
  await orm.execute(sql`
    insert into exchange_rates (currency, date, per_eur)
    values ('GBP', '2026-12-08', '0.8000000000'), ('GBP', '2026-12-09', '0.5000000000')
  `);

  const expense = await services.expenses.createPerDiem(employee.ctx, {
    description: null,
    leaveAt: "2026-12-08T06:10",
    returnAt: "2026-12-10T06:10",
    placeId: paris.id,
    meals: [],
  });

  expect(await expenseOf(services, employee.ctx, expense.id)).toMatchObject({
    total: { minor: 18720n, currency: "GBP" },
    lines: [
      {
        perDiemPlaceId: paris.id,
        amount: { minor: 9360n, currency: "GBP" },
        original: { minor: 11700n, currency: "EUR" },
      },
      {
        perDiemPlaceId: paris.id,
        amount: { minor: 9360n, currency: "GBP" },
        original: { minor: 11700n, currency: "EUR" },
      },
    ],
  });
});

test("a days override changes one period's place and meals", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const rates = await services.expenses.perDiemRates(employee.ctx);
  const paris = rates.find(({ city }) => city === "Paris")!;
  const berlin = rates.find(({ city }) => city === "Berlin")!;
  await orm.execute(sql`
    insert into exchange_rates (currency, date, per_eur) values ('GBP', '2026-12-08', '0.8000000000')
  `);

  const expense = await services.expenses.createPerDiem(employee.ctx, {
    description: null,
    leaveAt: "2026-12-08T06:10",
    returnAt: "2026-12-10T06:10",
    placeId: paris.id,
    meals: [],
    days: [
      { placeId: paris.id, meals: [] },
      { placeId: berlin.id, meals: ["breakfast"] },
    ],
  });

  expect(await expenseOf(services, employee.ctx, expense.id)).toMatchObject({
    total: { minor: 13968n, currency: "GBP" },
    lines: [
      {
        perDiemPlaceId: paris.id,
        meals: [],
        original: { minor: 11700n, currency: "EUR" },
        amount: { minor: 9360n, currency: "GBP" },
      },
      {
        perDiemPlaceId: berlin.id,
        meals: ["breakfast"],
        original: { minor: 5760n, currency: "EUR" },
        amount: { minor: 4608n, currency: "GBP" },
      },
    ],
  });
});

test("keeps a period under 5 hours at £0 inside a longer trip", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);

  const expense = await services.expenses.createPerDiem(employee.ctx, {
    description: null,
    leaveAt: "2026-12-07T09:00",
    returnAt: "2026-12-08T12:00",
    placeId: null,
    meals: [],
  });

  expect((await expenseOf(services, employee.ctx, expense.id)).lines).toMatchObject([
    { amount: { minor: 2500n, currency: "GBP" } },
    { amount: { minor: 0n, currency: "GBP" } },
  ]);
});

test("refuses a trip that pays nothing", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);

  await expect(
    services.expenses.createPerDiem(employee.ctx, {
      description: null,
      leaveAt: "2026-12-08T09:00",
      returnAt: "2026-12-08T12:00",
      placeId: null,
      meals: [],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "returnAt", code: "amount" }],
  });
});

test("stores the amount above HMRC as taxable", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await services.expenses.savePerDiemSettings(ADMIN, {
    ukFiveHourMinor: 500n,
    ukTenHourMinor: 1500n,
    ukFifteenHourMinor: 2500n,
    ukLateMinor: 1000n,
    breakfastPercent: 20,
    lunchPercent: 40,
    dinnerPercent: 40,
  });

  const expense = await services.expenses.createPerDiem(employee.ctx, {
    description: null,
    leaveAt: "2026-12-08T07:30",
    returnAt: "2026-12-08T21:15",
    placeId: null,
    meals: [],
  });

  expect((await expenseOf(services, employee.ctx, expense.id)).lines).toMatchObject([
    { amount: { minor: 2500n, currency: "GBP" }, taxable: { minor: 500n, currency: "GBP" } },
  ]);
});

test.for(["2026-12-08T07:30", "2026-12-08T07:29"])(
  "refuses a return at %s that is not after leaving",
  async (returnAt, { orm, seed }) => {
    const services = expensesServices(orm);
    const employee = await expensesEmployee(orm, seed);

    await expect(
      services.expenses.createPerDiem(employee.ctx, {
        description: null,
        leaveAt: "2026-12-08T07:30",
        returnAt,
        placeId: null,
        meals: [],
      }),
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "returnAt", code: "before_leave" }],
    });
  },
);

test("refuses a leave time on a day the calendar does not have", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);

  await expect(
    services.expenses.createPerDiem(employee.ctx, {
      description: null,
      leaveAt: "2026-02-30T07:30",
      returnAt: "2026-03-02T21:00",
      placeId: null,
      meals: [],
    }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT", fieldErrors: [{ field: "leaveAt" }] });
});

test("refuses a trip longer than 31 days", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);

  await expect(
    services.expenses.createPerDiem(employee.ctx, {
      description: null,
      leaveAt: "2026-11-01T07:30",
      returnAt: "2026-12-02T07:31",
      placeId: null,
      meals: [],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "returnAt", code: "too_long" }],
  });
});

test("refuses a days override with fewer entries than periods", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);

  await expect(
    services.expenses.createPerDiem(employee.ctx, {
      description: null,
      leaveAt: "2026-12-08T06:10",
      returnAt: "2026-12-10T06:10",
      placeId: null,
      meals: [],
      days: [{ placeId: null, meals: [] }],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "days", code: "count" }],
  });
});
