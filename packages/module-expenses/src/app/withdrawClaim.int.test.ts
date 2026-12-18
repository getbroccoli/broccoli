import { expect, expensesEmployee, expensesServices, recordMeal, test } from "#test/support";

async function submittedClaim(
  services: ReturnType<typeof expensesServices>,
  ctx: Parameters<typeof recordMeal>[1],
) {
  const lunch = await recordMeal(services, ctx, { amount: "30.00" });
  const dinner = await recordMeal(services, ctx, { amount: "42.50" });
  const claim = await services.claims.claimExpenses(ctx, {
    expenseIds: [lunch.id, dinner.id],
    title: "Leeds trip",
  });
  return { claim, expenseIds: [lunch.id, dinner.id] };
}

test("withdrawing a claim keeps its total and puts its expenses back to claim again", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const { claim, expenseIds } = await submittedClaim(services, employee.ctx);

  const withdrawn = await services.claims.withdrawClaim(employee.ctx, claim.id);

  expect(withdrawn).toMatchObject({ status: "withdrawn", total: { minor: 7250n } });
  const expenses = await services.expenses.readExpenses(employee.ctx, expenseIds);
  expect(
    [...expenses.values()].map(({ status, shared, claimId }) => [status, shared, claimId]),
  ).toEqual([
    ["not_claimed", "true", null],
    ["not_claimed", "true", null],
  ]);
});

test("a withdrawn expense can be claimed again", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const { claim, expenseIds } = await submittedClaim(services, employee.ctx);
  await services.claims.withdrawClaim(employee.ctx, claim.id);

  const again = await services.claims.claimExpenses(employee.ctx, { expenseIds, title: null });

  expect(again).toMatchObject({ status: "submitted" });
});

test("refuses to withdraw a claim twice", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const { claim } = await submittedClaim(services, employee.ctx);
  await services.claims.withdrawClaim(employee.ctx, claim.id);

  await expect(services.claims.withdrawClaim(employee.ctx, claim.id)).rejects.toMatchObject({
    code: "CONFLICT",
  });
});

test("refuses a colleague's claim as not found", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const colleague = await expensesEmployee(orm, seed);
  const { claim } = await submittedClaim(services, employee.ctx);

  await expect(services.claims.withdrawClaim(colleague.ctx, claim.id)).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
});
