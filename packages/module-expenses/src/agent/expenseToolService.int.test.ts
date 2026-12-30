import { NO_EMPLOYEE } from "@getbroccoli/sdk/agents";
import { addDays, todayInLondon } from "@getbroccoli/sdk/dates";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  categoryId,
  deliver,
  EMPLOYEE,
  expect,
  expenseAgentTools,
  expensesAgent,
  expensesEmployee,
  expensesServices,
  field,
  mealInput,
  preparedScan,
  servicesWith,
  test,
  UNREAD_FIELDS,
} from "#test/support";

const ORIGIN = "https://broccoli.example.com";

test("lists the person's expenses and leaves out a colleague's", async ({ orm, seed }) => {
  const { services, tools } = await expenseAgentTools(orm);
  const { agent } = await expensesAgent(orm, seed);
  const colleague = await expensesEmployee(orm, seed, { firstName: "Sam", lastName: "Carter" });
  await addMeal(services, agent, "Pret");
  await addMeal(services, colleague.ctx, "Their cafe");

  const listed = await tools.listMyExpenses(agent, ORIGIN);

  expect(listed).toMatchObject({ reason: null, hasMore: false });
  expect(listed.expenses.map(({ merchant }) => merchant)).toEqual(["Pret"]);
});

test("counts the lines of a receipt that has no exchange rate yet", async ({
  orm,
  seed,
  transact,
}) => {
  const { tools } = await expenseAgentTools(orm);
  const { services } = servicesWith(orm);
  const { agent, person } = await expensesAgent(orm, seed);
  const { attachmentId } = await preparedScan(services, person, transact);
  await deliver(services, transact, attachmentId, {
    status: "read",
    reading: {
      ...UNREAD_FIELDS,
      merchant: field("Hotel Exemple"),
      date: field("2026-12-08"),
      total: field("225.00"),
      currency: field("EUR"),
      items: {
        confidence: 0.99,
        value: [
          { description: "Room", amount: "189.00" },
          { description: "Breakfast", amount: "36.00" },
        ],
      },
    },
  });

  const { expenses } = await tools.listMyExpenses(agent, ORIGIN);

  expect(expenses).toMatchObject([{ merchant: "Hotel Exemple", total: null, lineCount: 2 }]);
});

test("adds a receipt expense with its lines", async ({ orm, seed }) => {
  const { services, tools } = await expenseAgentTools(orm);
  const { agent } = await expensesAgent(orm, seed);

  const expense = await tools.addExpense(
    agent,
    {
      spendDate: "2026-12-10",
      merchant: "Premier Inn",
      description: "Client visit",
      lines: [
        {
          categoryId: await categoryId(services, "Accommodation"),
          description: "Room",
          amount: "89.00",
          vatRate: "standard_20",
        },
        {
          categoryId: await categoryId(services, "Meals"),
          description: "Breakfast",
          amount: "12.50",
          vatRate: "standard_20",
        },
      ],
    },
    ORIGIN,
  );

  expect(expense).toMatchObject({
    status: "not_claimed",
    merchant: "Premier Inn",
    total: "101.50",
    currency: "GBP",
    claimId: null,
    lineCount: 2,
    link: `${ORIGIN}/expenses/${expense.expenseId}`,
    lines: [
      {
        description: "Room",
        amount: "89.00",
        vatRate: "standard_20",
        categoryName: "Accommodation",
      },
      { description: "Breakfast", amount: "12.50", vatRate: "standard_20", categoryName: "Meals" },
    ],
  });
});

test("refuses a spend date after today", async ({ orm, seed }) => {
  const { services, tools } = await expenseAgentTools(orm);
  const { agent } = await expensesAgent(orm, seed);

  await expect(
    tools.addExpense(agent, await mealInput(services, addDays(todayInLondon(), 1)), ORIGIN),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
});

test("prices a journey past 10,000 miles in two bands", async ({ orm, seed }) => {
  const { tools } = await expenseAgentTools(orm);
  const { agent } = await expensesAgent(orm, seed);

  const expense = await tools.addMileage(
    agent,
    {
      spendDate: "2026-12-10",
      origin: "London",
      destination: "Edinburgh",
      returnJourney: false,
      miles: "10500.0",
      vehicle: "car_or_van",
      passengers: 0,
      purpose: "Client visits this year",
    },
    ORIGIN,
  );

  expect(expense.miles).toBe("10500.0");
  expect(expense.kind).toBe("mileage");
  expect(
    expense.lines.map(({ miles, ratePence, categoryName }) => [miles, ratePence, categoryName]),
  ).toEqual([
    ["10000.0", 55, null],
    ["500.0", 25, null],
  ]);
});

test("refuses a read-only agent that adds, claims or attaches", async ({ orm, seed }) => {
  const { services, tools } = await expenseAgentTools(orm);
  const { agent, person } = await expensesAgent(orm, seed, ["broccoli:read"]);
  const meal = await addMeal(services, person, "Pret");

  await expect(
    tools.addExpense(agent, await mealInput(services, "2026-12-10"), ORIGIN),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(tools.addMileage(agent, mileageInput(), ORIGIN)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await expect(
    tools.claimExpenses(agent, { expenseIds: [meal.id], title: null }, ORIGIN),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(
    tools.attachReceipt(agent, { expenseId: meal.id, fileName: "receipt.png" }, ORIGIN),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("claims the person's expenses and reads the claim back", async ({ orm, seed }) => {
  const { services, tools } = await expenseAgentTools(orm);
  const { agent } = await expensesAgent(orm, seed);
  const meal = await tools.addExpense(agent, await mealInput(services, "2026-12-10"), ORIGIN);

  const claim = await tools.claimExpenses(
    agent,
    { expenseIds: [meal.expenseId], title: "December" },
    ORIGIN,
  );
  const read = await tools.readClaim(agent, claim.claimId, ORIGIN);

  expect(claim).toMatchObject({
    status: "submitted",
    title: "December",
    link: `${ORIGIN}/expenses/claims/${claim.claimId}`,
  });
  expect(read.expenses).toMatchObject([
    { expenseId: meal.expenseId, lines: [{ amount: "4.20", categoryName: "Meals" }], receipts: [] },
  ]);
});

test("takes ids an agent writes in capitals", async ({ orm, seed }) => {
  const { services, tools } = await expenseAgentTools(orm);
  const { agent } = await expensesAgent(orm, seed);
  const meal = await tools.addExpense(agent, await mealInput(services, "2026-12-10"), ORIGIN);

  const claim = await tools.claimExpenses(
    agent,
    { expenseIds: [meal.expenseId, meal.expenseId.toUpperCase()], title: null },
    ORIGIN,
  );
  const read = await tools.readClaim(agent, claim.claimId.toUpperCase(), ORIGIN);

  expect(read.expenses.map(({ expenseId }) => expenseId)).toEqual([meal.expenseId]);
});

test("refuses a colleague's expense", async ({ orm, seed }) => {
  const { services, tools } = await expenseAgentTools(orm);
  const { agent } = await expensesAgent(orm, seed);
  const colleague = await expensesEmployee(orm, seed, { firstName: "Sam", lastName: "Carter" });
  const theirs = await addMeal(services, colleague.ctx, "Theirs");

  await expect(
    tools.claimExpenses(agent, { expenseIds: [theirs.id], title: null }, ORIGIN),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("refuses a claim the person cannot read", async ({ orm, seed }) => {
  const { services, tools } = await expenseAgentTools(orm);
  const { agent } = await expensesAgent(orm, seed);
  const colleague = await expensesEmployee(orm, seed, { firstName: "Sam", lastName: "Carter" });
  const theirs = await addMeal(services, colleague.ctx, "Theirs");
  const claim = await services.claims.claimExpenses(colleague.ctx, {
    expenseIds: [theirs.id],
    title: "Theirs",
  });

  await expect(tools.readClaim(agent, claim.id, ORIGIN)).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
});

test("refuses an expense already in a claim", async ({ orm, seed }) => {
  const { services, tools } = await expenseAgentTools(orm);
  const { agent } = await expensesAgent(orm, seed);
  const meal = await tools.addExpense(agent, await mealInput(services, "2026-12-10"), ORIGIN);
  await tools.claimExpenses(agent, { expenseIds: [meal.expenseId], title: null }, ORIGIN);

  await expect(
    tools.claimExpenses(agent, { expenseIds: [meal.expenseId], title: null }, ORIGIN),
  ).rejects.toMatchObject({ code: "CONFLICT" });
});

test("lists the person's claims and leaves out a colleague's", async ({ orm, seed }) => {
  const { services, tools } = await expenseAgentTools(orm);
  const { agent } = await expensesAgent(orm, seed);
  const colleague = await expensesEmployee(orm, seed, { firstName: "Sam", lastName: "Carter" });
  const mine = await tools.addExpense(agent, await mealInput(services, "2026-12-10"), ORIGIN);
  const theirs = await addMeal(services, colleague.ctx, "Theirs");
  await tools.claimExpenses(agent, { expenseIds: [mine.expenseId], title: "Mine" }, ORIGIN);
  await services.claims.claimExpenses(colleague.ctx, {
    expenseIds: [theirs.id],
    title: "Theirs",
  });

  const listed = await tools.listMyClaims(agent, ORIGIN);

  expect(listed.claims.map(({ title }) => title)).toEqual(["Mine"]);
});

test("returns an upload link for the person's own expense", async ({ orm, seed }) => {
  const { services, tools } = await expenseAgentTools(orm);
  const { agent } = await expensesAgent(orm, seed);
  const meal = await addMeal(services, agent, "Pret");

  const link = await tools.attachReceipt(
    agent,
    { expenseId: meal.id, fileName: "receipt.png" },
    ORIGIN,
  );

  expect(link.uploadUrl.startsWith(`${ORIGIN}/`)).toBe(true);
  expect(link.command).toContain("receipt.png");
  expect(link.expiresAt).toEqual(expect.any(String));
});

test("refuses a receipt on a colleague's expense", async ({ orm, seed }) => {
  const { services, tools } = await expenseAgentTools(orm);
  const { agent } = await expensesAgent(orm, seed);
  const colleague = await expensesEmployee(orm, seed, { firstName: "Sam", lastName: "Carter" });
  const theirs = await addMeal(services, colleague.ctx, "Theirs");

  await expect(
    tools.attachReceipt(agent, { expenseId: theirs.id, fileName: "receipt.png" }, ORIGIN),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("refuses an upload link when no agent is connected", async ({ orm, seed }) => {
  const { services, tools } = await expenseAgentTools(orm);
  const person = await expensesEmployee(orm, seed);
  const meal = await addMeal(services, person.ctx, "Pret");

  await expect(
    tools.attachReceipt(person.ctx, { expenseId: meal.id, fileName: "receipt.png" }, ORIGIN),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("tells a caller with no employee record", async ({ orm }) => {
  const { tools } = await expenseAgentTools(orm);

  expect(await tools.listMyExpenses(EMPLOYEE, ORIGIN)).toEqual({
    expenses: [],
    hasMore: false,
    endCursor: null,
    reason: NO_EMPLOYEE,
  });
  expect(await tools.listMyClaims(EMPLOYEE, ORIGIN)).toEqual({
    claims: [],
    hasMore: false,
    endCursor: null,
    reason: NO_EMPLOYEE,
  });
});

type Services = ReturnType<typeof expensesServices>;

async function addMeal(services: Services, ctx: SecurityContext, merchant: string) {
  return services.expenses.createExpense(ctx, {
    ...(await mealInput(services, "2026-12-10")),
    merchant,
  });
}

function mileageInput() {
  return {
    spendDate: "2026-12-10",
    origin: "London",
    destination: "Edinburgh",
    returnJourney: false,
    miles: "12.0",
    vehicle: "car_or_van",
    passengers: 0,
    purpose: null,
  };
}
