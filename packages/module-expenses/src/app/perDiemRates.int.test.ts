import { sql } from "@getbroccoli/sdk/db";

import { ADMIN, expect, expensesEmployee, expensesServices, test } from "#test/support";

test("seeds Paris with HMRC rates and matching company rates", async ({ orm }) => {
  const services = expensesServices(orm);

  const rates = await services.expenses.perDiemRates(ADMIN);

  expect(rates.find(({ city }) => city === "Paris")).toMatchObject({
    country: "France",
    city: "Paris",
    currency: "EUR",
    hmrcOver5hMinor: 4000n,
    hmrcOver10hMinor: 8650n,
    hmrcFullDayMinor: 11700n,
    companyOver5hMinor: 4000n,
    companyOver10hMinor: 8650n,
    companyFullDayMinor: 11700n,
  });
});

test("finds Berlin with a partial, lower-case search", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);

  const rates = await services.expenses.perDiemRates(employee.ctx, "berl");

  expect(rates).toMatchObject([{ country: "Germany", city: "Berlin", currency: "EUR" }]);
});

test("saving overseas company rates leaves the HMRC rates unchanged", async ({ orm }) => {
  const services = expensesServices(orm);
  const paris = (await services.expenses.perDiemRates(ADMIN, "Paris")).find(
    ({ city }) => city === "Paris",
  )!;

  await services.expenses.savePerDiemRates(ADMIN, [
    { id: paris.id, over5hMinor: 5000n, over10hMinor: 9000n, fullDayMinor: 13000n },
  ]);

  const rates = await services.expenses.perDiemRates(ADMIN, "Paris");
  expect(rates.find(({ id }) => id === paris.id)).toMatchObject({
    hmrcOver5hMinor: 4000n,
    hmrcOver10hMinor: 8650n,
    hmrcFullDayMinor: 11700n,
    companyOver5hMinor: 5000n,
    companyOver10hMinor: 9000n,
    companyFullDayMinor: 13000n,
  });
});

test("the next UK quote uses the saved company rates", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const settings = { ...DEFAULT_SETTINGS, ukTenHourMinor: 1200n, ukLateMinor: 1500n };

  expect(await services.expenses.savePerDiemSettings(ADMIN, settings)).toEqual(settings);
  expect(await services.expenses.perDiemSettings(ADMIN)).toEqual(settings);
  const quote = await services.expenses.perDiemQuote(employee.ctx, {
    description: null,
    leaveAt: "2026-12-08T07:30",
    returnAt: "2026-12-08T21:15",
    placeId: null,
    meals: [],
  });

  expect(quote.lines).toMatchObject([
    { amount: { minor: 2700n, currency: "GBP" }, taxable: { minor: 700n, currency: "GBP" } },
  ]);
});

test("the next abroad quote uses the saved meal percentages", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const paris = (await services.expenses.perDiemRates(employee.ctx, "Paris")).find(
    ({ city }) => city === "Paris",
  )!;
  await orm.execute(sql`
    insert into exchange_rates (currency, date, per_eur) values ('GBP', '2026-12-08', '0.8000000000')
  `);
  const settings = {
    ...DEFAULT_SETTINGS,
    breakfastPercent: 25,
    lunchPercent: 35,
    dinnerPercent: 40,
  };

  expect(await services.expenses.savePerDiemSettings(ADMIN, settings)).toEqual(settings);
  expect(await services.expenses.perDiemSettings(ADMIN)).toEqual(settings);
  const quote = await services.expenses.perDiemQuote(employee.ctx, {
    description: null,
    leaveAt: "2026-12-08T06:10",
    returnAt: "2026-12-09T06:10",
    placeId: paris.id,
    meals: ["breakfast"],
  });

  expect(quote.lines).toMatchObject([
    { original: { minor: 8775n, currency: "EUR" }, amount: { minor: 7020n, currency: "GBP" } },
  ]);
});

test("an abroad quote shows each period's parts and the exchange rate it used", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const paris = (await services.expenses.perDiemRates(employee.ctx, "Paris")).find(
    ({ city }) => city === "Paris",
  )!;
  await orm.execute(sql`
    insert into exchange_rates (currency, date, per_eur) values ('GBP', '2026-12-08', '0.8000000000')
  `);

  const quote = await services.expenses.perDiemQuote(employee.ctx, {
    description: null,
    leaveAt: "2026-12-08T06:10",
    returnAt: "2026-12-09T06:10",
    placeId: paris.id,
    meals: ["breakfast"],
  });

  expect(quote.lines[0]!.parts).toEqual([
    { rule: "abroad_full_day", meal: null, amount: { minor: 11700n, currency: "EUR" } },
    { rule: "abroad_meal_provided", meal: "breakfast", amount: { minor: -2340n, currency: "EUR" } },
  ]);
  expect(quote.conversions).toEqual([
    { currency: "EUR", rate: "0.8000000000", rateDate: "2026-12-08" },
  ]);
});

test("an employee without MANAGE_SETTINGS cannot change overseas rates", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const paris = (await services.expenses.perDiemRates(employee.ctx, "Paris")).find(
    ({ city }) => city === "Paris",
  )!;

  await expect(
    services.expenses.savePerDiemRates(employee.ctx, [
      { id: paris.id, over5hMinor: 5000n, over10hMinor: 9000n, fullDayMinor: 13000n },
    ]),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("an employee without MANAGE_SETTINGS cannot change UK rates or meal percentages", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);

  await expect(
    services.expenses.savePerDiemSettings(employee.ctx, {
      ...DEFAULT_SETTINGS,
      ukTenHourMinor: 1200n,
      breakfastPercent: 25,
    }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});

const DEFAULT_SETTINGS = {
  ukFiveHourMinor: 500n,
  ukTenHourMinor: 1000n,
  ukFifteenHourMinor: 2500n,
  ukLateMinor: 1000n,
  breakfastPercent: 20,
  lunchPercent: 40,
  dinnerPercent: 40,
};
