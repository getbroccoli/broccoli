import {
  allowOldSpends,
  expect,
  expensesEmployee,
  expensesServices,
  recordMileage,
  test,
} from "#test/support";

test("prices a car journey before 6 April at the HMRC rate", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await allowOldSpends(services);
  const earlier = await recordMileage(services, employee.ctx, {
    spendDate: "2026-03-01",
    miles: "9880.0",
  });
  await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [earlier.id],
    title: null,
  });

  const journey = await recordMileage(services, employee.ctx, {
    spendDate: "2026-03-31",
    miles: "151.0",
  });

  expect(journey).toMatchObject({
    kind: "mileage",
    merchant: null,
    total: { minor: 6175n, currency: "GBP" },
    vat: { minor: 0n, currency: "GBP" },
    lines: [
      {
        categoryId: null,
        miles: "120.0",
        ratePence: 45,
        amount: { minor: 5400n, currency: "GBP" },
        taxable: { minor: 0n, currency: "GBP" },
        vatRate: "no_vat",
        vat: { minor: 0n, currency: "GBP" },
      },
      {
        categoryId: null,
        miles: "31.0",
        ratePence: 25,
        amount: { minor: 775n, currency: "GBP" },
        taxable: { minor: 0n, currency: "GBP" },
        vatRate: "no_vat",
        vat: { minor: 0n, currency: "GBP" },
      },
    ],
  });
});

test("prices a car journey in December at the company rate", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const earlier = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-01",
    miles: "9880.0",
  });
  await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [earlier.id],
    title: null,
  });

  const journey = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-05",
    miles: "151.0",
  });

  expect(journey).toMatchObject({
    total: { minor: 7375n, currency: "GBP" },
    lines: [
      {
        miles: "120.0",
        ratePence: 55,
        amount: { minor: 6600n, currency: "GBP" },
        taxable: { minor: 0n, currency: "GBP" },
      },
      {
        miles: "31.0",
        ratePence: 25,
        amount: { minor: 775n, currency: "GBP" },
        taxable: { minor: 0n, currency: "GBP" },
      },
    ],
  });
});

test("quotes a March journey in the tax year that started 6 April 2025", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await allowOldSpends(services);
  const earlier = await recordMileage(services, employee.ctx, {
    spendDate: "2026-03-01",
    miles: "9880.0",
  });
  await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [earlier.id],
    title: null,
  });

  const quote = await services.expenses.mileageQuote(employee.ctx, {
    spendDate: "2026-03-31",
    origin: "Leeds",
    destination: "York",
    returnJourney: false,
    miles: "151.0",
    vehicle: "car_or_van",
    passengers: 0,
    purpose: null,
  });

  expect(quote.taxYearStart).toBe("2025-04-06");
});

test("quotes a December journey with its tax year, counted miles and bands", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const earlier = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-01",
    miles: "9880.0",
  });
  await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [earlier.id],
    title: null,
  });

  const quote = await services.expenses.mileageQuote(employee.ctx, {
    spendDate: "2026-12-05",
    origin: "Leeds",
    destination: "York",
    returnJourney: false,
    miles: "151.0",
    vehicle: "car_or_van",
    passengers: 0,
    purpose: null,
  });

  expect(quote).toEqual({
    lines: [
      {
        band: "first",
        miles: "120.0",
        ratePence: 55,
        amount: { minor: 6600n, currency: "GBP" },
        taxable: { minor: 0n, currency: "GBP" },
      },
      {
        band: "above",
        miles: "31.0",
        ratePence: 25,
        amount: { minor: 775n, currency: "GBP" },
        taxable: { minor: 0n, currency: "GBP" },
      },
    ],
    total: { minor: 7375n, currency: "GBP" },
    taxYearStart: "2026-04-06",
    milesBefore: "9880.0",
    milesAfter: "10031.0",
  });
});

test("counts only car and van miles against the 10,000-mile limit", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const car = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-01",
    miles: "9900.0",
  });
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [car.id], title: null });
  const motorcycle = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-02",
    miles: "500.0",
    vehicle: "motorcycle",
  });
  await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [motorcycle.id],
    title: null,
  });

  const journey = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-05",
    miles: "200.0",
  });

  expect(journey).toMatchObject({
    total: { minor: 8000n, currency: "GBP" },
    lines: [
      { miles: "100.0", ratePence: 55, amount: { minor: 5500n, currency: "GBP" } },
      { miles: "100.0", ratePence: 25, amount: { minor: 2500n, currency: "GBP" } },
    ],
  });
});

test("prices a motorcycle journey in one line at its rate", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);

  const journey = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-05",
    miles: "10.0",
    vehicle: "motorcycle",
  });

  expect(journey).toMatchObject({
    total: { minor: 240n, currency: "GBP" },
    lines: [
      {
        miles: "10.0",
        ratePence: 24,
        amount: { minor: 240n, currency: "GBP" },
        taxable: { minor: 0n, currency: "GBP" },
      },
    ],
  });
});

test("adds a passenger line for each passenger mile at the passenger rate", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);

  const journey = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-05",
    miles: "10.0",
    passengers: 2,
  });

  expect(journey).toMatchObject({
    total: { minor: 650n, currency: "GBP" },
    lines: [
      {
        miles: "10.0",
        ratePence: 55,
        amount: { minor: 550n, currency: "GBP" },
        taxable: { minor: 0n, currency: "GBP" },
      },
      {
        miles: "20.0",
        ratePence: 5,
        amount: { minor: 100n, currency: "GBP" },
        taxable: { minor: 0n, currency: "GBP" },
      },
    ],
  });
});
