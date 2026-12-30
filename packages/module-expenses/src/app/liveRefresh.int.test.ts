import { todayInLondon } from "@getbroccoli/sdk/dates";

import {
  decideAll,
  employeeServices,
  expect,
  expensesEmployee,
  expensesServices,
  expensesTeam,
  financeEmployee,
  heardDuring,
  mealInput,
  OWNER,
  preparedScan,
  recordMeal,
  recordMileage,
  servicesWith,
  test,
  toPay,
} from "#test/support";

const EXPENSE_CREATED = "CREATED expenses.Expense";
const EXPENSE_UPDATED = "UPDATED expenses.Expense";
const EXPENSE_DELETED = "DELETED expenses.Expense";
const CLAIM_CREATED = "CREATED expenses.Claim";
const CLAIM_UPDATED = "UPDATED expenses.Claim";

test("a recorded expense refreshes its employee's lists", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee } = await expensesTeam(orm, seed);

  const heard = await heardDuring(orm, services, employee.ctx, () =>
    recordMeal(services, employee.ctx, { receipt: false }),
  );

  expect(heard).toEqual([EXPENSE_CREATED]);
});

test("a changed unshared expense refreshes its employee's lists", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee } = await expensesTeam(orm, seed);
  const { id } = await recordMeal(services, employee.ctx);
  const input = await mealInput(services, "2026-12-11");

  const heard = await heardDuring(orm, services, employee.ctx, () =>
    services.expenses.changeExpense(employee.ctx, { ...input, expenseId: id }),
  );

  expect(heard).toEqual([EXPENSE_UPDATED]);
});

test("a changed unshared expense stays unheard by its employee's manager", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const { id } = await recordMeal(services, employee.ctx);
  const input = await mealInput(services, "2026-12-11");

  const heard = await heardDuring(orm, services, manager.ctx, () =>
    services.expenses.changeExpense(employee.ctx, { ...input, expenseId: id }),
  );

  expect(heard).toEqual([]);
});

test("changed unshared mileage refreshes its employee's lists", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee } = await expensesTeam(orm, seed);
  const { id } = await recordMileage(services, employee.ctx);

  const heard = await heardDuring(orm, services, employee.ctx, () =>
    services.expenses.updateMileage(employee.ctx, {
      expenseId: id,
      spendDate: "2026-12-05",
      origin: "Leeds",
      destination: "York",
      returnJourney: false,
      miles: "24.0",
      vehicle: "car_or_van",
      passengers: 0,
      purpose: null,
    }),
  );

  expect(heard).toEqual([EXPENSE_UPDATED]);
});

test("a deleted unshared expense refreshes its employee's lists", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee } = await expensesTeam(orm, seed);
  const { id } = await recordMeal(services, employee.ctx);

  const heard = await heardDuring(orm, services, employee.ctx, () =>
    services.expenses.deleteExpense(employee.ctx, id),
  );

  expect(heard).toEqual([EXPENSE_DELETED]);
});

test("a deleted unshared expense stays unheard by its employee's manager", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const { id } = await recordMeal(services, employee.ctx);

  const heard = await heardDuring(orm, services, manager.ctx, () =>
    services.expenses.deleteExpense(employee.ctx, id),
  );

  expect(heard).toEqual([]);
});

test("a deleted expense that was once claimed refreshes the manager's lists", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const { id } = await recordMeal(services, employee.ctx);
  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [id],
    title: null,
  });
  await services.claims.withdrawClaim(employee.ctx, claim.id);

  const heard = await heardDuring(orm, services, manager.ctx, () =>
    services.expenses.deleteExpense(employee.ctx, id),
  );

  expect(heard).toEqual([EXPENSE_DELETED]);
});

test("a submitted claim refreshes the manager's claims and expenses", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const { id } = await recordMeal(services, employee.ctx);

  const heard = await heardDuring(orm, services, manager.ctx, () =>
    services.claims.claimExpenses(employee.ctx, { expenseIds: [id], title: "Leeds" }),
  );

  expect(heard).toEqual([CLAIM_CREATED, EXPENSE_UPDATED]);
});

test("a withdrawn claim refreshes the manager's claims and expenses", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const { id } = await recordMeal(services, employee.ctx);
  const claim = await services.claims.claimExpenses(employee.ctx, {
    expenseIds: [id],
    title: "Leeds",
  });

  const heard = await heardDuring(orm, services, manager.ctx, () =>
    services.claims.withdrawClaim(employee.ctx, claim.id),
  );

  expect(heard).toEqual([CLAIM_UPDATED, EXPENSE_UPDATED]);
});

test("a decided claim refreshes the employee's claims and expenses", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const { id } = await recordMeal(services, employee.ctx);
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [id], title: "Leeds" });
  const [task] = (await services.tasks.listMyTasks(manager.ctx)).needsYou;

  const heard = await heardDuring(orm, services, employee.ctx, () =>
    services.tasks.markDone(manager.ctx, task!.id, {
      result: { items: decideAll(1, "approved"), comment: null },
    }),
  );

  expect(heard).toEqual([CLAIM_UPDATED, EXPENSE_UPDATED]);
});

test("a paid claim, and its payment undone, refresh the employee's claims", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const finance = await financeEmployee(orm, seed);
  const { claimId } = await toPay(services, employee, manager, "Leeds", "30.00");
  const today = todayInLondon();

  const paid = await heardDuring(orm, services, employee.ctx, () =>
    services.payouts.markPaid(
      finance.ctx,
      { claimIds: [claimId], paidOn: today, method: "payroll", reference: null },
      today,
    ),
  );
  const undone = await heardDuring(orm, services, employee.ctx, () =>
    services.payouts.undoPaid(finance.ctx, { claimId, reason: "Wrong account" }),
  );

  expect([paid, undone]).toEqual([[CLAIM_UPDATED], [CLAIM_UPDATED]]);
});

test("a claim that moves to a new manager refreshes who it waits for", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee } = await expensesTeam(orm, seed);
  const newManager = await expensesEmployee(orm, seed);
  const { id } = await recordMeal(services, employee.ctx);
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [id], title: null });
  const people = employeeServices(orm, { transact: services.transact });

  const heard = await heardDuring(orm, services, employee.ctx, () =>
    people.setManagers(OWNER, { employeeIds: [employee.id], managerId: newManager.id }),
  );

  expect(heard).toContain(CLAIM_UPDATED);
});

test("a finished receipt reading refreshes its employee's lists", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const { employee } = await expensesTeam(orm, seed);
  const { attachmentId } = await preparedScan(services, employee.ctx, transact);

  const heard = await heardDuring(orm, services, employee.ctx, () =>
    services.transact((tx) => {
      tx.publish("files.receipt_read", { attachmentId, status: "failed", reason: "unreachable" });
      return Promise.resolve();
    }),
  );

  expect(heard).toEqual([EXPENSE_UPDATED]);
});

test("a receipt sent to be read refreshes its employee's lists", async ({
  orm,
  seed,
  transact,
}) => {
  const { services } = servicesWith(orm);
  const { employee } = await expensesTeam(orm, seed);

  // `transact` stores the file, so only the queued reading is heard here.
  const heard = await heardDuring(orm, services, employee.ctx, () =>
    preparedScan(services, employee.ctx, transact),
  );

  expect(heard).toEqual([EXPENSE_CREATED, EXPENSE_UPDATED]);
});

test("a removed receipt refreshes its employee's lists", async ({ orm, seed, transact }) => {
  const { services } = servicesWith(orm);
  const { employee } = await expensesTeam(orm, seed);
  const receipt = await preparedScan(services, employee.ctx, transact);

  const heard = await heardDuring(orm, services, employee.ctx, () =>
    services.expenses.syncReceipt(employee.ctx, { ...receipt, removed: true }),
  );

  expect(heard).toEqual([EXPENSE_UPDATED]);
});
