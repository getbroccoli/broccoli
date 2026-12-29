import {
  ADMIN,
  decideAll,
  expect,
  expensesEmployee,
  expensesServices,
  expensesTeam,
  recordMileage,
  test,
} from "#test/support";

test("reprices an unclaimed journey when read after a company rate edit", async ({ orm, seed }) => {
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
    { vehicle: "car_or_van", companyFirstPence: 65, companyAbovePence: 25 },
  ]);
  const read = (await services.expenses.readExpenses(employee.ctx, [journey.id])).get(journey.id)!;

  expect(read.lines).toMatchObject([{ ratePence: 65, amount: { minor: 650n, currency: "GBP" } }]);
});

test("keeps a claimed journey at the rate it was claimed at after a rate edit", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const journey = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-05",
    miles: "10.0",
  });
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [journey.id], title: null });

  await services.expenses.updateMileageRates(ADMIN, [
    { vehicle: "car_or_van", companyFirstPence: 65, companyAbovePence: 25 },
  ]);
  const read = (await services.expenses.readExpenses(employee.ctx, [journey.id])).get(journey.id)!;

  expect(read.lines).toMatchObject([{ ratePence: 55, amount: { minor: 550n, currency: "GBP" } }]);
});

test("prices a journey created and claimed after a rate edit at the new rate", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await services.expenses.updateMileageRates(ADMIN, [
    { vehicle: "car_or_van", companyFirstPence: 65, companyAbovePence: 25 },
  ]);

  const journey = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-05",
    miles: "10.0",
  });
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [journey.id], title: null });
  const read = (await services.expenses.readExpenses(employee.ctx, [journey.id])).get(journey.id)!;

  expect(read.lines).toMatchObject([{ ratePence: 65, amount: { minor: 650n, currency: "GBP" } }]);
});

test("does not count one draft journey's miles against another", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const claimed = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-01",
    miles: "9000.0",
  });
  await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [claimed.id],
    title: null,
  });
  await recordMileage(services, employee.ctx, { spendDate: "2026-12-05", miles: "2000.0" });

  const small = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-05",
    miles: "100.0",
  });

  expect(small.lines).toMatchObject([
    { miles: "100.0", ratePence: 55, amount: { minor: 5500n, currency: "GBP" } },
  ]);
});

test("prices claimed journeys in their expenseIds order", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const claimed = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-01",
    miles: "9000.0",
  });
  await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [claimed.id],
    title: null,
  });
  const big = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-05",
    miles: "2000.0",
  });
  const small = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-05",
    miles: "100.0",
  });

  await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [big.id, small.id],
    title: null,
  });
  const read = (await services.expenses.readExpenses(employee.ctx, [small.id])).get(small.id)!;

  expect(read.lines).toMatchObject([
    { miles: "100.0", ratePence: 25, amount: { minor: 2500n, currency: "GBP" } },
  ]);
});

test("keeps an earlier journey in the first band when a later claim comes first", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const claimed = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-01",
    miles: "9000.0",
  });
  await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [claimed.id],
    title: null,
  });
  const small = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-05",
    miles: "100.0",
  });
  const big = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-05",
    miles: "2000.0",
  });

  await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [small.id, big.id],
    title: null,
  });
  const read = await services.expenses.readExpenses(employee.ctx, [small.id, big.id]);

  expect(read.get(small.id)!.lines).toMatchObject([
    { miles: "100.0", ratePence: 55, amount: { minor: 5500n, currency: "GBP" } },
  ]);
  expect(read.get(big.id)!.lines).toMatchObject([
    { miles: "900.0", ratePence: 55, amount: { minor: 49500n, currency: "GBP" } },
    { miles: "1100.0", ratePence: 25, amount: { minor: 27500n, currency: "GBP" } },
  ]);
});

test("recomputes an unclaimed journey when its claim is withdrawn", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const claimed = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-01",
    miles: "9900.0",
  });
  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [claimed.id],
    title: null,
  });
  const journey = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-05",
    miles: "200.0",
  });
  expect(journey.lines).toMatchObject([
    { miles: "100.0", ratePence: 55, amount: { minor: 5500n, currency: "GBP" } },
    { miles: "100.0", ratePence: 25, amount: { minor: 2500n, currency: "GBP" } },
  ]);

  await services.claims.withdrawClaim(employee.ctx, claim.id);
  const read = (await services.expenses.readExpenses(employee.ctx, [journey.id])).get(journey.id)!;

  expect(read.lines).toMatchObject([
    { miles: "200.0", ratePence: 55, amount: { minor: 11000n, currency: "GBP" } },
  ]);
});

test("quotes journeys that cross 10,000 miles together at what their claim pays", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const first = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-05",
    miles: "9000.0",
  });
  const second = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-06",
    miles: "6000.0",
  });
  const expenseIds = [first.id, second.id];

  const quote = await services.checks.quoteClaim(employee.ctx, expenseIds);
  const claim = await services.claims.claimExpenses(employee.ctx, { expenseIds, title: null });

  expect(quote).toEqual({
    total: { minor: 675_000n, currency: "GBP" },
    cuts: [
      {
        expenseId: second.id,
        name: "Mileage · 6,000 miles to York",
        text: "You get £1,800.00 of £3,300.00. Miles after 10,000 in a tax year are paid at the lower rate.",
      },
    ],
    refusal: null,
  });
  expect(claim.total).toEqual(quote.total);
});

test.for([
  { miles: "10.0", amounts: "£4.50 of £5.50" },
  { miles: "12000.0", amounts: "£5,000.00 of £6,000.00" },
])(
  "says the rate changed when a rejected journey of $miles miles pays less",
  async ({ miles, amounts }, { orm, seed }) => {
    const services = expensesServices(orm);
    const { employee, manager } = await expensesTeam(orm, seed);
    const journey = await recordMileage(services, employee.ctx, {
      spendDate: "2026-12-05",
      miles,
    });
    await services.claims.claimExpenses(employee.ctx, { expenseIds: [journey.id], title: null });
    const [task] = (await services.tasks.listMyTasks(manager.ctx)).needsYou;
    await services.tasks.markDone(manager.ctx, task!.id, {
      result: { items: decideAll(1, "rejected", "Wrong day"), comment: null },
    });
    await services.expenses.updateMileageRates(ADMIN, [
      { vehicle: "car_or_van", companyFirstPence: 45, companyAbovePence: 25 },
    ]);

    const quote = await services.checks.quoteClaim(employee.ctx, [journey.id]);

    expect(quote.cuts).toMatchObject([
      { text: `You get ${amounts}. The mileage rate has changed since you added this.` },
    ]);
  },
);

test("quotes a saved journey in its own currency after the company changed its own", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const journey = await recordMileage(services, employee.ctx, {
    spendDate: "2026-12-05",
    miles: "10.0",
  });
  const inEuros = expensesServices(orm, undefined, { currency: "EUR" });

  const quote = await inEuros.expenses.mileageQuote(employee.ctx, {
    ...journey.mileage!,
    expenseId: journey.id,
    spendDate: "2026-12-05",
  });

  expect(quote.total).toEqual({ minor: 550n, currency: "GBP" });
});

test("pays the car's miles when the company pays nothing for passengers", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const journey = await recordMileage(services, employee.ctx, { miles: "20.0", passengers: 1 });
  expect(journey.total).toEqual({ minor: 1_200n, currency: "GBP" });

  await services.expenses.updateMileageRates(ADMIN, [
    { vehicle: "passenger", companyFirstPence: 0, companyAbovePence: 0 },
  ]);
  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [journey.id],
    title: null,
  });

  expect(claim.total).toEqual({ minor: 1_100n, currency: "GBP" });
});

test("refuses to claim a journey whose rate became nothing", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const journey = await recordMileage(services, employee.ctx);
  await services.expenses.updateMileageRates(ADMIN, [
    { vehicle: "car_or_van", companyFirstPence: 0, companyAbovePence: 0 },
  ]);

  expect(await services.checks.quoteClaim(employee.ctx, [journey.id])).toMatchObject({
    total: { minor: 0n },
    cuts: [{ text: "You get £0.00 of £5.50. The mileage rate has changed since you added this." }],
    refusal:
      "Mileage · 10 miles to York pays nothing at the current mileage rates, so it can’t be claimed.",
  });
  const claiming = services.claims.claimExpenses(employee.ctx, {
    expenseIds: [journey.id],
    title: null,
  });

  await expect(claiming).rejects.toMatchObject({
    message:
      "Mileage · 10 miles to York pays nothing at the current mileage rates, so it can’t be claimed.",
  });
  const read = (await services.expenses.readExpenses(employee.ctx, [journey.id])).get(journey.id)!;
  expect(read).toMatchObject({ status: "not_claimed", total: { minor: 550n, currency: "GBP" } });
});
