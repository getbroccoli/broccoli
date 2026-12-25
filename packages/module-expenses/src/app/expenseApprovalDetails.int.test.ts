import { formatDay, parseCalendarDate } from "@getbroccoli/sdk/dates";

import {
  expect,
  expensesServices,
  expensesTeam,
  recordMeal,
  recordMileage,
  setMealsLimit,
  test,
} from "#test/support";

import { expenseApprovalDetails } from "./expenseApprovalDetails";

test("an approver reads what a claimed meal was", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const lunch = await recordMeal(services, employee.ctx, { amount: "31.50" });
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [lunch.id], title: null });

  const details = await expenseApprovalDetails(orm)(manager.ctx, [lunch.id]);

  expect(details.get(lunch.id)).toEqual([
    { label: "Merchant", value: "Pret" },
    { label: "Total", value: "£31.50" },
    { label: "Date", value: formatDay(parseCalendarDate("2026-12-10")!) },
    { label: "Category", value: "Meals" },
  ]);
});

test("an approver reads how many people a meal with a limit per person covers", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  await setMealsLimit(services, { amountMinor: 2500n, basis: "per_person", action: "warn" });
  const lunch = await recordMeal(services, employee.ctx);
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [lunch.id], title: null });

  const details = await expenseApprovalDetails(orm)(manager.ctx, [lunch.id]);

  expect(details.get(lunch.id)).toContainEqual({ label: "People", value: "1" });
});

test("an approver reads the journey of a mileage expense", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const journey = await recordMileage(services, employee.ctx, {
    returnJourney: true,
    miles: "1200",
    purpose: "Client visit",
  });
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [journey.id], title: null });

  const details = await expenseApprovalDetails(orm)(manager.ctx, [journey.id]);

  expect(details.get(journey.id)).toEqual(
    expect.arrayContaining([
      { label: "Journey", value: "Leeds to York and back, 1,200 miles" },
      { label: "Purpose", value: "Client visit" },
    ]),
  );
});

test("an unclaimed expense tells the manager nothing", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const lunch = await recordMeal(services, employee.ctx);

  expect(await expenseApprovalDetails(orm)(manager.ctx, [lunch.id])).toEqual(new Map());
});
