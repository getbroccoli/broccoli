import {
  ADMIN,
  expect,
  expensesEmployee,
  expensesServices,
  recordMileage,
  test,
} from "#test/support";

test("replacing an unclaimed journey stores the new miles and price", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const journey = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-05",
    miles: "10.0",
  });
  expect(journey.lines).toMatchObject([
    { ratePence: 55, amount: { minor: 550n, currency: "GBP" } },
  ]);

  const updated = await services.expenses.updateMileage(employee.ctx, {
    expenseId: journey.id,
    spendDate: "2026-12-05",
    origin: "Leeds",
    destination: "York",
    returnJourney: false,
    miles: "20.0",
    vehicle: "car_or_van",
    passengers: 0,
    purpose: "Client visit",
  });

  expect(updated.mileage).toMatchObject({ miles: "20.0", purpose: "Client visit" });
  expect(updated.lines).toMatchObject([{ miles: "20.0", ratePence: 55, amount: { minor: 1100n } }]);
  const read = (await services.expenses.readExpenses(employee.ctx, [journey.id])).get(journey.id)!;
  expect(read.mileage).toMatchObject({ miles: "20.0", purpose: "Client visit" });
  expect(read.lines).toMatchObject([{ miles: "20.0", ratePence: 55, amount: { minor: 1100n } }]);
});

test("refuses to update a claimed journey", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const journey = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-05",
    miles: "10.0",
  });
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [journey.id], title: null });

  await expect(
    services.expenses.updateMileage(employee.ctx, {
      expenseId: journey.id,
      spendDate: "2026-12-05",
      origin: "Leeds",
      destination: "York",
      returnJourney: false,
      miles: "20.0",
      vehicle: "car_or_van",
      passengers: 0,
      purpose: "Client visit",
    }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  const read = (await services.expenses.readExpenses(employee.ctx, [journey.id])).get(journey.id)!;
  expect(read.mileage).toMatchObject({ miles: "10.0" });
  expect(read.lines).toMatchObject([{ ratePence: 55, amount: { minor: 550n } }]);
});

test("a rate of nothing does not wipe the stored lines", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const journey = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-05",
    miles: "10.0",
  });
  expect(journey.lines).toMatchObject([
    { ratePence: 55, amount: { minor: 550n, currency: "GBP" } },
  ]);

  await services.expenses.updateMileageRates(ADMIN, [
    { vehicle: "car_or_van", companyFirstPence: 0, companyAbovePence: 0 },
  ]);
  const read = (await services.expenses.readExpenses(employee.ctx, [journey.id])).get(journey.id)!;

  expect(read.lines).toHaveLength(1);
  expect(read.lines).toMatchObject([{ ratePence: 55, amount: { minor: 550n, currency: "GBP" } }]);
});
