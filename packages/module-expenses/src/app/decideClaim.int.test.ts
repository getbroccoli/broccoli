import {
  expect,
  expensesEmployee,
  expensesServices,
  expensesTeam,
  decideAll,
  recordLeedsVisit,
  recordMeal,
  recordMileage,
  rejectLast,
  test,
} from "#test/support";

import { EXPENSE_RECORD_TYPE, expenseProperty } from "./expenseRecordType";

test("the manager gets one task for the claim, with each expense to decide", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const expenseIds = await recordLeedsVisit(services, employee.ctx);

  await services.claims.claimExpenses(employee.ctx, { expenseIds, title: "Leeds client visit" });

  const { needsYou } = await services.tasks.listMyTasks(manager.ctx);
  expect(needsYou.map(({ title }) => title)).toEqual(["Aisha Begum's claim: Leeds client visit"]);
});

test("the task says what is asked: each expense, paid as one claim", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const expenseIds = await recordLeedsVisit(services, employee.ctx);

  await services.claims.claimExpenses(employee.ctx, { expenseIds, title: null });

  const { needsYou } = await services.tasks.listMyTasks(manager.ctx);
  expect(needsYou[0]?.description).toBe(
    "4 expenses · £214.60. Approve or reject each expense. Approved ones are paid as one claim.",
  );
});

test("the task for a single expense asks about that one", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const lunch = await recordMeal(services, employee.ctx);

  await services.claims.claimExpenses(employee.ctx, { expenseIds: [lunch.id], title: null });

  const { needsYou } = await services.tasks.listMyTasks(manager.ctx);
  expect(needsYou[0]?.description).toBe("1 expense · £30.00. Approve or reject it.");
});

test("approving three and rejecting the taxi leaves £186.40 to pay and the taxi not claimed", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const expenseIds = await recordLeedsVisit(services, employee.ctx);
  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds,
    title: "Leeds client visit",
  });
  const [task] = (await services.tasks.listMyTasks(manager.ctx)).needsYou;

  await services.tasks.markDone(manager.ctx, task!.id, {
    result: { items: rejectLast(4, "No receipt"), comment: null },
  });

  const decided = (await services.claims.readClaims(employee.ctx, [claim.id])).get(claim.id);
  expect(decided).toMatchObject({ status: "to_pay", total: { minor: 18640n, currency: "GBP" } });
  const notClaimed = await services.expenses.listOwnExpenses(employee.ctx, {
    statuses: ["not_claimed", "rejected"],
  });
  expect(
    notClaimed.edges.map(({ node }) => [
      node.merchant,
      node.status,
      node.claimId,
      node.rejectedFromClaimId,
      node.decisionComment,
    ]),
  ).toEqual([["Taxi", "rejected", null, claim.id, "No receipt"]]);
});

test("the claim still lists its rejected expense beside the approved ones", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const expenseIds = await recordLeedsVisit(services, employee.ctx);
  const claim = await services.claims.claimExpenses(employee.ctx, { expenseIds, title: null });
  const [task] = (await services.tasks.listMyTasks(manager.ctx)).needsYou;

  await services.tasks.markDone(manager.ctx, task!.id, {
    result: { items: rejectLast(4, "No receipt"), comment: null },
  });

  const listed = (await services.expenses.readClaimExpenses(employee.ctx, [claim.id])).get(
    claim.id,
  );
  expect(listed?.map(({ merchant, status }) => [merchant, status]).sort()).toEqual([
    ["LNER", "approved"],
    ["Premier Inn", "approved"],
    ["Pret", "approved"],
    ["Taxi", "rejected"],
  ]);
});

test("approving all puts the whole claim to pay", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const expenseIds = await recordLeedsVisit(services, employee.ctx);
  const claim = await services.claims.claimExpenses(employee.ctx, { expenseIds, title: null });
  const [task] = (await services.tasks.listMyTasks(manager.ctx)).needsYou;

  await services.tasks.markDone(manager.ctx, task!.id, {
    result: { items: decideAll(4, "approved"), comment: null },
  });

  expect((await services.claims.readClaims(employee.ctx, [claim.id])).get(claim.id)).toMatchObject({
    status: "to_pay",
    total: { minor: 21460n },
  });
  const expenses = await services.expenses.readExpenses(employee.ctx, expenseIds);
  expect(
    [...expenses.values()].map(({ status, decidedByEmployeeId }) => [status, decidedByEmployeeId]),
  ).toEqual(expenseIds.map(() => ["approved", manager.id]));
});

test("rejecting every expense closes the claim with nothing to pay", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const expenseIds = await recordLeedsVisit(services, employee.ctx);
  const claim = await services.claims.claimExpenses(employee.ctx, { expenseIds, title: null });
  const [task] = (await services.tasks.listMyTasks(manager.ctx)).needsYou;

  await services.tasks.markDone(manager.ctx, task!.id, {
    result: { items: decideAll(4, "rejected", "Personal trip"), comment: null },
  });

  expect((await services.claims.readClaims(employee.ctx, [claim.id])).get(claim.id)).toMatchObject({
    status: "closed",
    total: { minor: 0n },
  });
  const expenses = await services.expenses.readExpenses(employee.ctx, expenseIds);
  expect(
    [...expenses.values()].map(({ status, decisionComment }) => [status, decisionComment]),
  ).toEqual(expenseIds.map(() => ["rejected", "Personal trip"]));
});

test("the manager reads the claim and its expenses", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const expenseIds = await recordLeedsVisit(services, employee.ctx);
  const claim = await services.claims.claimExpenses(employee.ctx, { expenseIds, title: null });

  expect([...(await services.claims.readClaims(manager.ctx, [claim.id])).keys()]).toEqual([
    claim.id,
  ]);
  expect(
    (await services.expenses.readClaimExpenses(manager.ctx, [claim.id])).get(claim.id),
  ).toHaveLength(4);
});

test("the manager does not read an expense their report has not claimed", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const lunch = await recordMeal(services, employee.ctx);

  expect((await services.expenses.readExpenses(manager.ctx, [lunch.id])).size).toBe(0);
});

test("a rejected expense is claimed again in a new claim", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const expenseIds = await recordLeedsVisit(services, employee.ctx);
  await services.claims.claimExpenses(employee.ctx, { expenseIds, title: null });
  const [task] = (await services.tasks.listMyTasks(manager.ctx)).needsYou;
  await services.tasks.markDone(manager.ctx, task!.id, {
    result: { items: rejectLast(4, "No receipt"), comment: null },
  });
  const taxiId = expenseIds[3]!;

  const again = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [taxiId],
    title: null,
  });

  expect((await services.expenses.readExpenses(employee.ctx, [taxiId])).get(taxiId)).toMatchObject({
    status: "submitted",
    claimId: again.id,
    rejectedFromClaimId: null,
    decisionComment: null,
  });
});

test("a decided claim keeps what was submitted after its rejected expense is claimed again", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const expenseIds = await recordLeedsVisit(services, employee.ctx);
  const claim = await services.claims.claimExpenses(employee.ctx, { expenseIds, title: null });
  const [task] = (await services.tasks.listMyTasks(manager.ctx)).needsYou;
  await services.tasks.markDone(manager.ctx, task!.id, {
    result: { items: rejectLast(4, "No receipt"), comment: null },
  });

  await services.claims.claimExpenses(employee.ctx, { expenseIds: [expenseIds[3]!], title: null });

  expect((await services.claims.readClaims(employee.ctx, [claim.id])).get(claim.id)).toMatchObject({
    submittedTotal: { minor: 21460n, currency: "GBP" },
    total: { minor: 18640n, currency: "GBP" },
  });
});

test("withdrawing a claim takes its task from the manager", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const expenseIds = await recordLeedsVisit(services, employee.ctx);
  const claim = await services.claims.claimExpenses(employee.ctx, { expenseIds, title: null });

  await services.claims.withdrawClaim(employee.ctx, claim.id);

  expect((await services.tasks.listMyTasks(manager.ctx)).needsYou).toEqual([]);
});

test("with nobody else to approve, the employee decides their own claim", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const expenseIds = await recordLeedsVisit(services, employee.ctx);
  const claim = await services.claims.claimExpenses(employee.ctx, { expenseIds, title: null });
  const [task] = (await services.tasks.listMyTasks(employee.ctx)).needsYou;

  await services.tasks.markDone(employee.ctx, task!.id, {
    result: { items: decideAll(4, "approved"), comment: null },
  });

  expect((await services.claims.readClaims(employee.ctx, [claim.id])).get(claim.id)).toMatchObject({
    status: "to_pay",
  });
});

test("notes each decision in its expense's history", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const expenseIds = await recordLeedsVisit(services, employee.ctx);
  await services.claims.claimExpenses(employee.ctx, { expenseIds, title: null });
  const [task] = (await services.tasks.listMyTasks(manager.ctx)).needsYou;

  await services.tasks.markDone(manager.ctx, task!.id, {
    result: { items: rejectLast(4, "No receipt"), comment: null },
  });

  const history = await services.records.readHistory(
    employee.ctx,
    EXPENSE_RECORD_TYPE,
    expenseIds[3]!,
    {},
  );
  expect(history.edges[0]!.node).toMatchObject({
    cause: { kind: "PROCESS_RUN" },
    changes: [
      { field: "status", oldValue: "submitted", newValue: "rejected" },
      { field: "decidedByEmployeeId", oldValue: null, newValue: manager.id },
      { field: "decisionComment", oldValue: null, newValue: "No receipt" },
    ],
  });
});

test("each expense reads as its merchant and total, as the manager's task lists it", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const [lner] = await recordLeedsVisit(services, employee.ctx);

  const read = await expenseProperty(orm).readRecords([lner!]);

  expect(read.get(lner!)?.record).toMatchObject({ title: "LNER\u00a0·\u00a0£92.00" });
});

test("a journey reads as where it went, so two on one claim can be told apart", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const journey = await recordMileage(services, employee.ctx, {
    destination: "York",
    returnJourney: true,
    miles: "48",
  });

  const read = await expenseProperty(orm).readRecords([journey.id]);

  expect(read.get(journey.id)?.record).toMatchObject({
    title: "Mileage · 48 miles to York and back\u00a0·\u00a0£26.40",
  });
});

test("the task lists the expenses by spend date, whatever order they were picked in", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const expenseIds = await recordLeedsVisit(services, employee.ctx);
  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: expenseIds.toReversed(),
    title: null,
  });
  const [task] = (await services.tasks.listMyTasks(manager.ctx)).needsYou;

  await services.tasks.markDone(manager.ctx, task!.id, {
    result: { items: rejectLast(4, "No receipt"), comment: null },
  });

  const listed = await services.expenses.readClaimExpenses(employee.ctx, [claim.id]);
  expect(listed.get(claim.id)?.map(({ merchant, status }) => [merchant, status])).toEqual(
    expect.arrayContaining([["Taxi", "rejected"]]),
  );
});
