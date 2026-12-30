import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  createGraphqlContext,
  expect,
  expensesEmployee,
  expensesServices,
  expensesTeam,
  financeEmployee,
  perRequest,
  recordMeal,
  test,
} from "#test/support";

import { expenseLoaders, readableByIds } from "./expenseLoaders";

type Services = ReturnType<typeof expensesServices>;

test("reads the caller's expenses in the order asked, each once", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const aisha = await expensesEmployee(orm, seed);
  const lunch = await recordMeal(services, aisha.ctx, { merchant: "Pret" });
  const train = await recordMeal(services, aisha.ctx, { merchant: "LNER" });

  const read = await readableByIds(loadersFor(services, aisha.ctx).expenses, [
    train.id,
    lunch.id.toUpperCase(),
    lunch.id,
  ]);

  expect(read.map(({ merchant }) => merchant)).toEqual(["LNER", "Pret"]);
});

test("leaves an unclaimed expense out for everyone but its employee", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const finance = await financeEmployee(orm, seed);
  const colleague = await expensesEmployee(orm, seed);
  const { id } = await recordMeal(services, employee.ctx);

  for (const { ctx } of [manager, finance, colleague]) {
    expect(await readableByIds(loadersFor(services, ctx).expenses, [id])).toEqual([]);
  }
});

test("reads a report's claim for their manager and not for a colleague", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const colleague = await expensesEmployee(orm, seed);
  const { id: expenseId } = await recordMeal(services, employee.ctx);
  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [expenseId],
    title: "Leeds client visit",
  });

  const forManager = await readableByIds(loadersFor(services, manager.ctx).claims, [claim.id]);
  const forColleague = await readableByIds(loadersFor(services, colleague.ctx).claims, [claim.id]);

  expect(forManager.map(({ title }) => title)).toEqual(["Leeds client visit"]);
  expect(forColleague).toEqual([]);
});

test("refuses more than 1000 ids", async ({ orm, seed }) => {
  const { ctx } = await expensesEmployee(orm, seed);
  const ids = Array.from({ length: 1001 }, () => crypto.randomUUID());

  await expect(
    readableByIds(loadersFor(expensesServices(orm), ctx).expenses, ids),
  ).rejects.toMatchObject({ fieldErrors: [{ field: "ids", code: "too_many" }] });
});

function loadersFor(services: Services, ctx: SecurityContext) {
  return expenseLoaders({ ...services, perRequest })(createGraphqlContext(ctx));
}
