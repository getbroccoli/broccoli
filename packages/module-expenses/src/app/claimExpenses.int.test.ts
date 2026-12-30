import {
  ADMIN,
  deliver,
  expect,
  expenseOf,
  expensesEmployee,
  expensesServices,
  field,
  preparedScan,
  recordMeal,
  servicesWith,
  test,
  UNREAD_FIELDS,
} from "#test/support";

import { EXPENSE_RECORD_TYPE } from "./expenseRecordType";

test("claims two expenses together under a title", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const lunch = await recordMeal(services, employee.ctx, { amount: "30.00" });
  const dinner = await recordMeal(services, employee.ctx, { amount: "42.50" });

  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [lunch.id, dinner.id],
    title: "Leeds trip",
  });

  expect(claim).toMatchObject({
    title: "Leeds trip",
    status: "submitted",
    total: { minor: 7250n, currency: "GBP" },
  });
  const expenses = await services.expenses.readExpenses(employee.ctx, [lunch.id, dinner.id]);
  expect(
    [...expenses.values()].map(({ status, shared, claimId }) => [status, shared, claimId]),
  ).toEqual([
    ["submitted", "true", claim.id],
    ["submitted", "true", claim.id],
  ]);
});

test("lists a claim's expenses earliest spend first", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const taxi = await recordMeal(services, employee.ctx, {
    merchant: "Taxi",
    spendDate: "2026-12-07",
  });
  const lner = await recordMeal(services, employee.ctx, {
    merchant: "LNER",
    spendDate: "2026-12-04",
  });
  const hotel = await recordMeal(services, employee.ctx, {
    merchant: "Premier Inn",
    spendDate: "2026-12-05",
  });
  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [taxi.id, lner.id, hotel.id],
    title: null,
  });

  const listed = (await services.expenses.readClaimExpenses(employee.ctx, [claim.id])).get(
    claim.id,
  );

  expect(listed?.map(({ merchant }) => merchant)).toEqual(["LNER", "Premier Inn", "Taxi"]);
});

test("shows the claim under the employee's claims as submitted", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const lunch = await recordMeal(services, employee.ctx);
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [lunch.id], title: "December" });

  const claims = await services.claims.listOwnClaims(employee.ctx, {});

  expect(claims.edges.map(({ node }) => [node.title, node.status, node.expenseCount])).toEqual([
    ["December", "submitted", 1],
  ]);
});

test("a claimed expense is shared, so an admin reads it", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const lunch = await recordMeal(services, employee.ctx);
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [lunch.id], title: null });

  expect([...(await services.expenses.readExpenses(ADMIN, [lunch.id])).keys()]).toEqual([lunch.id]);
});

test("notes the claim in the expense's history", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const lunch = await recordMeal(services, employee.ctx);
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [lunch.id], title: null });

  const history = await services.records.readHistory(
    employee.ctx,
    EXPENSE_RECORD_TYPE,
    lunch.id,
    {},
  );

  expect(history.edges.map(({ node }) => [node.operation, node.cause.kind])).toEqual([
    ["UPDATED", "expenses.claimed"],
    ["UPDATED", "EDITED_DIRECTLY"],
    ["CREATED", "EDITED_DIRECTLY"],
  ]);
});

test("refuses an expense already waiting in a claim", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const lunch = await recordMeal(services, employee.ctx);
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [lunch.id], title: null });

  await expect(
    services.claims.claimExpenses(employee.ctx, { expenseIds: [lunch.id], title: null }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
});

test("refuses a colleague's expense as not found", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const colleague = await expensesEmployee(orm, seed);
  const lunch = await recordMeal(services, employee.ctx);

  await expect(
    services.claims.claimExpenses(colleague.ctx, { expenseIds: [lunch.id], title: null }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("claims nothing while one receipt still needs an exchange rate", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const employee = await expensesEmployee(orm, seed);
  const lunch = await recordMeal(services, employee.ctx);
  const { expenseId, attachmentId } = await preparedScan(services, employee.ctx, transact);
  await deliver(services, transact, attachmentId, {
    status: "read",
    reading: {
      ...UNREAD_FIELDS,
      merchant: field("Hotel Exemple"),
      date: field("2026-12-08"),
      total: field("433.90"),
      currency: field("EUR"),
      categoryName: field("Accommodation"),
    },
  });

  await expect(
    services.claims.claimExpenses(employee.ctx, {
      expenseIds: [lunch.id, expenseId],
      title: null,
    }),
  ).rejects.toMatchObject({ message: "Hotel Exemple needs an exchange rate." });
  expect(await expenseOf(services, employee.ctx, lunch.id)).toMatchObject({
    status: "not_claimed",
    claimId: null,
  });
});

test("refuses a claim of no expenses", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);

  await expect(
    services.claims.claimExpenses(employee.ctx, { expenseIds: [], title: null }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
});
