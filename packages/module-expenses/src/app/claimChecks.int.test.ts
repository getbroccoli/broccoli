import { addDays, formatShortDay, todayInLondon } from "@getbroccoli/sdk/dates";
import {
  ADMIN,
  expect,
  expensesEmployee,
  expensesServices,
  expensesTeam,
  recordMeal,
  recordMileage,
  test,
} from "#test/support";

test("a meals line over a blocking limit refuses submit and stays unclaimed", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await setMealsLimit(services, { amountMinor: 2500n, basis: "per_expense", action: "block" });
  const lunch = await recordMeal(services, employee.ctx, { amount: "26.00", merchant: "Pret" });

  await expect(
    services.claims.claimExpenses(employee.ctx, { expenseIds: [lunch.id], title: null }),
  ).rejects.toThrow("Meals is over its £25.00 an expense limit (£26.00 used).");
  expect(
    (await services.expenses.readExpenses(employee.ctx, [lunch.id])).get(lunch.id)?.status,
  ).toBe("not_claimed");
});

test("a warning limit still submits and shows on the approver's decision", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  await setMealsLimit(services, { amountMinor: 2500n, basis: "per_expense", action: "warn" });
  const lunch = await recordMeal(services, employee.ctx, { amount: "26.00" });

  const before = await services.checks.warningsFor(employee.ctx, [lunch.id]);
  expect(before.get(lunch.id)).toMatchObject([{ text: "Over the Meals limit", reason: null }]);

  await services.claims.claimExpenses(employee.ctx, { expenseIds: [lunch.id], title: null });

  expect([
    ...(await services.checks.approvalNotes(manager.ctx, [lunch.id])).get(lunch.id)!,
  ]).toEqual(["Over the Meals limit"]);
});

test("two meals claimed together on one day can cross a daily limit", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await setMealsLimit(services, { amountMinor: 2500n, basis: "per_day", action: "block" });
  const today = todayInLondon();
  const first = await recordMeal(services, employee.ctx, {
    amount: "15.00",
    merchant: "Pret",
    spendDate: today,
  });
  const second = await recordMeal(services, employee.ctx, {
    amount: "15.00",
    merchant: "Cafe",
    spendDate: today,
  });

  await expect(
    services.claims.claimExpenses(employee.ctx, { expenseIds: [first.id, second.id], title: null }),
  ).rejects.toThrow("Meals is over its £25.00 a day limit (£30.00 used).");
});

test("a submitted meal counts toward the next claim on that day", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await setMealsLimit(services, { amountMinor: 2500n, basis: "per_day", action: "block" });
  const today = todayInLondon();
  const first = await recordMeal(services, employee.ctx, { amount: "20.00", spendDate: today });
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [first.id], title: null });
  const second = await recordMeal(services, employee.ctx, {
    amount: "10.00",
    merchant: "Cafe",
    spendDate: today,
  });

  await expect(
    services.claims.claimExpenses(employee.ctx, { expenseIds: [second.id], title: null }),
  ).rejects.toThrow("Meals is over its £25.00 a day limit (£30.00 used).");
});

test("a receipt over the threshold with no file refuses submit", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const taxi = await recordMeal(services, employee.ctx, {
    merchant: "Taxi",
    amount: "28.20",
    receipt: false,
  });

  await expect(
    services.claims.claimExpenses(employee.ctx, { expenseIds: [taxi.id], title: null }),
  ).rejects.toThrow("Taxi needs a receipt: it's over £0.00.");
  expect((await services.checks.warningsFor(employee.ctx, [taxi.id])).get(taxi.id)).toMatchObject([
    { text: "Missing receipt", reason: "Taxi needs a receipt: it's over £0.00." },
  ]);
});

test("a receipt at the threshold needs no file", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await services.settings.update(ADMIN, {
    vatRegistered: true,
    receiptRequiredAbove: "10.00",
    maxSpendAgeDays: 90,
  });
  const at = await recordMeal(services, employee.ctx, { amount: "10.00", receipt: false });
  const over = await recordMeal(services, employee.ctx, {
    amount: "10.01",
    merchant: "Cafe",
    receipt: false,
  });

  await services.claims.claimExpenses(employee.ctx, { expenseIds: [at.id], title: null });
  await expect(
    services.claims.claimExpenses(employee.ctx, { expenseIds: [over.id], title: "Over" }),
  ).rejects.toThrow("Cafe needs a receipt: it's over £10.00.");
});

test("refuses a spend older than the maximum age", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const old = await recordMeal(services, employee.ctx, {
    merchant: "Cafe",
    spendDate: addDays(todayInLondon(), -91),
  });

  await expect(
    services.claims.claimExpenses(employee.ctx, { expenseIds: [old.id], title: null }),
  ).rejects.toThrow("Cafe is too old to claim: a spend can be at most 90 days old.");
});

test("allows a spend on the earliest day", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const edge = await recordMeal(services, employee.ctx, {
    spendDate: addDays(todayInLondon(), -90),
  });

  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [edge.id],
    title: null,
  });

  expect(claim.status).toBe("submitted");
});

test("a possible duplicate warns and does not block", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const day = todayInLondon();
  await recordMeal(services, employee.ctx, { merchant: "Taxi", amount: "28.20", spendDate: day });
  const again = await recordMeal(services, employee.ctx, {
    merchant: "Taxi",
    amount: "28.20",
    spendDate: day,
  });

  const warnings = await services.checks.warningsFor(employee.ctx, [again.id]);
  expect(warnings.get(again.id)?.map((warning) => warning.text)).toEqual([
    `Maybe a duplicate of Taxi · £28.20 · ${formatShortDay(day)}`,
  ]);
  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [again.id],
    title: null,
  });
  expect(claim.status).toBe("submitted");
});

test("mileage needs no receipt", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const journey = await recordMileage(services, employee.ctx);

  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [journey.id],
    title: null,
  });

  expect(claim.status).toBe("submitted");
  expect(
    (await services.checks.warningsFor(employee.ctx, [journey.id])).get(journey.id) ?? [],
  ).toEqual([]);
});

async function setMealsLimit(
  services: ReturnType<typeof expensesServices>,
  limit: {
    amountMinor: bigint;
    basis: "per_expense" | "per_day" | "per_month";
    action: "warn" | "block";
  },
) {
  const meals = (await services.categories.listCategories(ADMIN)).find(
    (category) => category.name === "Meals",
  )!;
  await services.categories.changeCategory(ADMIN, {
    ...meals,
    limitAmountMinor: limit.amountMinor,
    limitBasis: limit.basis,
    limitAction: limit.action,
  });
}
