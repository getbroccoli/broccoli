import type { Orm } from "@getbroccoli/sdk/db";

import { categoryId, expect, expensesAgent, expensesServices, test } from "#test/support";

import type { ExpenseInput } from "../app";
import { createExpenseAgentToolService } from "./expenseToolService";

const ORIGIN = "https://broccoli.example.com";

test("lists categories with the id a new line uses", async ({ orm, seed }) => {
  const { services, tools } = agentTools(orm);
  const { agent } = await expensesAgent(orm, seed);

  const listed = await tools.listCategories(agent);
  const meals = listed.categories.find(({ name }) => name === "Meals");

  expect(meals).toEqual({ id: await categoryId(services, "Meals"), name: "Meals", active: true });
});

test("returns the next page of expenses after the first", async ({ orm, seed }) => {
  const { services, tools } = agentTools(orm);
  const { agent } = await expensesAgent(orm, seed);
  await tools.addExpense(agent, await mealInput(services, "2026-12-01", "Older"), ORIGIN);
  await tools.addExpense(agent, await mealInput(services, "2026-12-10", "Newer"), ORIGIN);

  const first = await tools.listMyExpenses(agent, ORIGIN, { first: 1 });
  const second = await tools.listMyExpenses(agent, ORIGIN, { first: 1, after: first.endCursor });

  expect(first.expenses.map(({ merchant }) => merchant)).toEqual(["Newer"]);
  expect(first.hasMore).toBe(true);
  expect(second.expenses.map(({ merchant }) => merchant)).toEqual(["Older"]);
  expect(second.hasMore).toBe(false);
});

test("lists only the expense statuses asked for", async ({ orm, seed }) => {
  const { services, tools } = agentTools(orm);
  const { agent } = await expensesAgent(orm, seed);
  const claimed = await tools.addExpense(agent, await mealInput(services, "2026-12-02"), ORIGIN);
  const open = await tools.addExpense(agent, await mealInput(services, "2026-12-03"), ORIGIN);
  await tools.claimExpenses(agent, { expenseIds: [claimed.expenseId], title: null }, ORIGIN);

  const listed = await tools.listMyExpenses(agent, ORIGIN, { statuses: ["not_claimed"] });

  expect(listed.expenses.map(({ expenseId }) => expenseId)).toEqual([open.expenseId]);
});

test("returns the next page of claims after the first", async ({ orm, seed }) => {
  const { services, tools } = agentTools(orm);
  const { agent } = await expensesAgent(orm, seed);
  const earlier = await tools.addExpense(agent, await mealInput(services, "2026-12-01"), ORIGIN);
  const later = await tools.addExpense(agent, await mealInput(services, "2026-12-02"), ORIGIN);
  await tools.claimExpenses(agent, { expenseIds: [earlier.expenseId], title: "Earlier" }, ORIGIN);
  await tools.claimExpenses(agent, { expenseIds: [later.expenseId], title: "Later" }, ORIGIN);

  const first = await tools.listMyClaims(agent, ORIGIN, { first: 1 });
  const second = await tools.listMyClaims(agent, ORIGIN, { first: 1, after: first.endCursor });

  expect(first.claims.map(({ title }) => title)).toEqual(["Later"]);
  expect(first.hasMore).toBe(true);
  expect(second.claims.map(({ title }) => title)).toEqual(["Earlier"]);
  expect(second.hasMore).toBe(false);
});

type Services = ReturnType<typeof expensesServices>;

function agentTools(orm: Orm) {
  const services = expensesServices(orm);
  return {
    services,
    tools: createExpenseAgentToolService({
      expenses: services.expenses,
      claims: services.claims,
      records: services.records,
      categories: services.categories,
    }),
  };
}

async function mealInput(
  services: Services,
  spendDate: string,
  merchant = "Pret",
): Promise<ExpenseInput> {
  return {
    spendDate,
    merchant,
    description: null,
    lines: [
      {
        categoryId: await categoryId(services, "Meals"),
        description: null,
        amount: "4.20",
        vatRate: "standard_20",
      },
    ],
  };
}
