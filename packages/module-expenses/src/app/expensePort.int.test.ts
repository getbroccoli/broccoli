import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  categoryId,
  decideAll,
  expect,
  expensesEmployee,
  expensesServices,
  expensesTeam,
  financeEmployee,
  recordMeal,
  recordMileage,
  recordPorts,
  signedIn,
  test,
  titlesPageByPage,
} from "#test/support";

import { EXPENSE, EXPENSE_RECORD_TYPE } from "./expenseRecordType";

type Services = ReturnType<typeof expensesServices>;
type Ports = ReturnType<typeof recordPorts>;

test("an employee finds their own unshared expense in every read", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const lunch = await recordMeal(services, employee.ctx, { merchant: "Pret" });

  expect(await everyRead(recordPorts(orm), employee.ctx, lunch.id)).toEqual({
    listed: ["Pret"],
    searched: ["Pret"],
    grouped: [["not_claimed", 1]],
    counted: 1,
    read: ["Pret"],
  });
});

test("nobody else finds an unshared expense in any read", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const finance = await financeEmployee(orm, seed);
  const colleague = await expensesEmployee(orm, seed);
  const lunch = await recordMeal(services, employee.ctx, { merchant: "Pret" });
  const ports = recordPorts(orm);

  for (const { ctx } of [manager, finance, colleague]) {
    expect(await everyRead(ports, ctx, lunch.id)).toEqual({
      listed: [],
      searched: [],
      grouped: [],
      counted: 0,
      read: [],
    });
  }
});

test("a claimed expense reaches the manager and Finance, not a colleague", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const finance = await financeEmployee(orm, seed);
  const colleague = await expensesEmployee(orm, seed);
  const lunch = await recordMeal(services, employee.ctx, { merchant: "Pret" });
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [lunch.id], title: null });
  const ports = recordPorts(orm);

  expect(await titles(ports, manager.ctx)).toEqual(["Pret"]);
  expect(await titles(ports, finance.ctx)).toEqual(["Pret"]);
  expect(await titles(ports, colleague.ctx)).toEqual([]);
});

test("lists an expense with its employee, day, category, kind, status and total", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const { createdAt } = await recordMeal(services, employee.ctx, {
    merchant: "Pret",
    amount: "4.20",
    spendDate: "2026-12-05",
  });

  const [row] = await rows(recordPorts(orm), employee.ctx, {});

  expect(row?.values).toEqual({
    expense: "Pret",
    employee: employee.id,
    date: "2026-12-05",
    category: "Meals",
    claim: null,
    kind: "receipt",
    status: "not_claimed",
    total: { minor: "420", currency: "GBP" },
    created: createdAt.toISOString(),
  });
});

test("a receipt nobody filled in yet has no day, category or total", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await services.expenses.prepareReceipt(employee.ctx);

  const [row] = await rows(recordPorts(orm), employee.ctx, {});

  expect(row).toMatchObject({
    title: "Expense",
    values: { date: null, category: null, total: null },
  });
});

test("the category names every category of the expense once", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await recordHotelWithMeals(services, employee.ctx);
  const ports = recordPorts(orm);

  const [listed] = await rows(ports, employee.ctx, {});
  const [read] = await ports.readRecordsByIds(employee.ctx, EXPENSE_RECORD_TYPE, [listed!.id]);

  expect(listed?.values.category).toBe("Accommodation, Meals");
  expect(read?.values.category).toBe("Accommodation, Meals");
});

test("mileage reads as its own category", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await recordMileage(services, employee.ctx);

  const [row] = await rows(recordPorts(orm), employee.ctx, {});

  expect(row?.values).toMatchObject({ category: "Mileage", kind: "mileage" });
});

test("a category filter keeps every expense with a line in it", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await recordHotelWithMeals(services, employee.ctx);
  await recordMeal(services, employee.ctx, { merchant: "Pret" });
  await recordMileage(services, employee.ctx);

  const listed = await titles(recordPorts(orm), employee.ctx, {
    filter: [{ field: "category", contains: "accommodation" }],
  });

  expect(listed).toEqual(["Premier Inn"]);
});

test("a search finds mileage by its destination", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await recordMileage(services, employee.ctx, { destination: "York" });
  await recordMileage(services, employee.ctx, { destination: "Hull" });

  const found = await titles(recordPorts(orm), employee.ctx, { search: "mileage york" });

  expect(found).toEqual(["Mileage · 10 miles to York"]);
});

test("the latest spend comes first, and a receipt without a date yet above it", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await services.expenses.prepareReceipt(employee.ctx);
  await recordMeal(services, employee.ctx, { merchant: "Pret", spendDate: "2026-12-05" });
  await recordMeal(services, employee.ctx, { merchant: "LNER", spendDate: "2026-12-04" });

  expect(await titles(recordPorts(orm), employee.ctx)).toEqual(["Expense", "Pret", "LNER"]);
});

test("the default order pages through every expense once", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await recordMeal(services, employee.ctx, { merchant: "Pret", spendDate: "2026-12-05" });
  await recordMeal(services, employee.ctx, { merchant: "LNER", spendDate: "2026-12-04" });
  await services.expenses.prepareReceipt(employee.ctx);

  expect(await titlesPageByPage(recordPorts(orm), employee.ctx, EXPENSE_RECORD_TYPE)).toEqual([
    "Expense",
    "Pret",
    "LNER",
  ]);
});

test.for(["expense", "date", "kind", "status", "total", "created"])(
  "pages by %s reach every expense once, the unfilled one too",
  async (field, { orm, seed }) => {
    const services = expensesServices(orm);
    const employee = await expensesEmployee(orm, seed);
    await recordMeal(services, employee.ctx, { merchant: "Pret" });
    await recordMileage(services, employee.ctx);
    await services.expenses.prepareReceipt(employee.ctx);

    const seen = await titlesPageByPage(recordPorts(orm), employee.ctx, EXPENSE_RECORD_TYPE, field);

    expect(seen.sort()).toEqual(["Expense", "Mileage · 10 miles to York", "Pret"]);
  },
);

test("an expense links to the claim it is in, then to the one it was rejected from", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const lunch = await recordMeal(services, employee.ctx);
  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [lunch.id],
    title: "Leeds",
  });
  const ports = recordPorts(orm);
  const inClaim = { filter: [{ field: "claim", equalsJson: claim.id }] };

  expect(await rows(ports, employee.ctx, inClaim)).toMatchObject([
    { values: { status: "submitted", claim: claim.id } },
  ]);

  const [task] = (await services.tasks.listMyTasks(manager.ctx)).needsYou;
  await services.tasks.markDone(manager.ctx, task!.id, {
    result: { items: decideAll(1, "rejected", "No receipt"), comment: null },
  });

  expect(await rows(ports, employee.ctx, inClaim)).toMatchObject([
    { values: { status: "rejected", claim: claim.id } },
  ]);
});

test("the claim's title stays hidden from a reader of the expense who can't read the claim", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed);
  const lunch = await recordMeal(services, employee.ctx, { merchant: "Pret" });
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [lunch.id], title: "Leeds" });
  const ports = recordPorts(orm);
  const fields = { fields: ["expense", "claim"] };

  const forFinance = await ports.exportRecords(finance.ctx, EXPENSE_RECORD_TYPE, fields);
  const forAuditor = await ports.exportRecords(
    readsClaimedExpenses(orm, finance.id),
    EXPENSE_RECORD_TYPE,
    fields,
  );

  expect(forFinance.text).toBe("\uFEFFExpense,Claim\r\nPret,Leeds\r\n");
  expect(forAuditor.text).toBe("\uFEFFExpense,Claim\r\nPret,\r\n");
});

/** What each kind of read answers the caller about the expense called "Pret". */
async function everyRead(ports: Ports, ctx: SecurityContext, id: string) {
  const groups = await ports.groupRecords(ctx, EXPENSE_RECORD_TYPE, { field: "status" });
  const page = await ports.listRecords(ctx, EXPENSE_RECORD_TYPE, {});
  const read = await ports.readRecordsByIds(ctx, EXPENSE_RECORD_TYPE, [id]);
  return {
    listed: page.edges.map(({ node }) => node.title),
    searched: await titles(ports, ctx, { search: "pret" }),
    grouped: groups.map(({ value, count }) => [value, count]),
    counted: await page.totalCount(),
    read: read.map(({ title }) => title),
  };
}

async function titles(ports: Ports, ctx: SecurityContext, args: ListArgs = {}) {
  return (await rows(ports, ctx, args)).map(({ title }) => title);
}

type ListArgs = Parameters<Ports["listRecords"]>[2];

async function rows(ports: Ports, ctx: SecurityContext, args: ListArgs) {
  const { edges } = await ports.listRecords(ctx, EXPENSE_RECORD_TYPE, args);
  return edges.map(({ node }) => node);
}

/** The person signed in with a profile that reads every claimed expense, and no claim. */
function readsClaimedExpenses(orm: Orm, employeeId: string) {
  const onlyRecords = { shared: ["true"] };
  return signedIn(orm, {
    employeeId,
    grants: [{ key: "read.all", object: EXPENSE, scope: "all", actions: ["read"], onlyRecords }],
  });
}

/** One expense with two Meals lines and one Accommodation line. */
async function recordHotelWithMeals(services: Services, ctx: SecurityContext) {
  const [meals, accommodation] = await Promise.all([
    categoryId(services, "Meals"),
    categoryId(services, "Accommodation"),
  ]);
  return services.expenses.createExpense(ctx, {
    spendDate: "2026-12-05",
    merchant: "Premier Inn",
    description: null,
    lines: [meals, accommodation, meals].map((category) => ({
      categoryId: category,
      description: null,
      amount: "10.00",
      vatRate: "standard_20",
    })),
  });
}
