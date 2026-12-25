import {
  EMPLOYEE,
  expect,
  expensesEmployee,
  expensesServices,
  expensesTeam,
  financeEmployee,
  recordMeal,
  test,
} from "#test/support";

import { sql } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

type Services = ReturnType<typeof expensesServices>;

test("an employee lists only their own claims", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const colleague = await expensesEmployee(orm, seed);
  await claim(services, employee.ctx, "Mine");
  await claim(services, colleague.ctx, "Theirs");

  const listed = await services.claims.listClaims(employee.ctx, {});

  expect(listed.edges.map(({ node }) => node.title)).toEqual(["Mine"]);
});

test("a manager lists their own claims and their reports', not anyone else's", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const outsider = await expensesEmployee(orm, seed, { firstName: "Sam", lastName: "Carter" });
  await claim(services, employee.ctx, "Aisha's lunch");
  await claim(services, manager.ctx, "Rachel's taxi");
  await claim(services, outsider.ctx, "Sam's hotel");

  const listed = await services.claims.listClaims(manager.ctx, {});

  expect(listed.edges.map(({ node }) => node.title).sort()).toEqual([
    "Aisha's lunch",
    "Rachel's taxi",
  ]);
});

test("the next page continues among claims submitted in the same instant", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await claim(services, employee.ctx, "Lunch");
  await claim(services, employee.ctx, "Taxi");
  await orm.execute(sql`update expense_claims set submitted_at = '2026-12-01 09:00:00.123456+00'`);

  const first = await services.claims.listClaims(employee.ctx, { first: 1 });
  const second = await services.claims.listClaims(employee.ctx, {
    first: 1,
    after: first.pageInfo.endCursor,
  });

  const titles = [...first.edges, ...second.edges].map(({ node }) => node.title);
  expect(titles.sort()).toEqual(["Lunch", "Taxi"]);
});

test("a caller who is not an employee lists no claims", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await claim(services, employee.ctx, "Mine");

  const listed = await services.claims.listClaims(EMPLOYEE, {});

  expect(listed.edges).toEqual([]);
});

test("a finance holder lists every claim", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed);
  await claim(services, employee.ctx, "Leeds client visit");

  const listed = await services.claims.listClaims(finance.ctx, {});

  expect(listed.edges.map(({ node }) => node.title)).toEqual(["Leeds client visit"]);
});

test("an employee filter lists that person's claims", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const aisha = await expensesEmployee(orm, seed);
  const sam = await expensesEmployee(orm, seed);
  await claim(services, aisha.ctx, "Aisha's lunch");
  await claim(services, sam.ctx, "Sam's taxi");

  const listed = await services.claims.listClaims(finance.ctx, { employeeIds: [aisha.id] });

  expect(listed.edges.map(({ node }) => node.title)).toEqual(["Aisha's lunch"]);
});

test("excluding an employee leaves that person's claims out", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const aisha = await expensesEmployee(orm, seed);
  const sam = await expensesEmployee(orm, seed);
  await claim(services, aisha.ctx, "Aisha's lunch");
  await claim(services, sam.ctx, "Sam's taxi");

  const listed = await services.claims.listClaims(finance.ctx, {
    excludedEmployeeIds: [sam.id],
  });

  expect(listed.edges.map(({ node }) => node.title)).toEqual(["Aisha's lunch"]);
});

async function claim(services: Services, ctx: SecurityContext, title: string) {
  const expense = await recordMeal(services, ctx);
  return services.claims.claimExpenses(ctx, { expenseIds: [expense.id], title });
}
