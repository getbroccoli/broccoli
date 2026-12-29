import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import {
  decideAll,
  expect,
  expensesEmployee,
  expensesServices,
  expensesTeam,
  financeEmployee,
  readsOwnExpenses,
  recordMeal,
  rejectLast,
  setMealsLimit,
  test,
} from "#test/support";

type Services = ReturnType<typeof expensesServices>;
type Person = Awaited<ReturnType<typeof expensesEmployee>>;

const DAILY_20 = { amountMinor: 2000n, basis: "per_day", action: "pay_up_to_limit" } as const;
const TODAY = parseCalendarDate("2026-12-18")!;
const POUNDS_20 = { minor: 2000n, currency: "GBP" };

test("a claim over the limit goes in and pays the limit", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  await setMealsLimit(services, DAILY_20);
  const lunch = await recordMeal(services, employee.ctx, { amount: "31.50" });

  const claim = await claimMeals(services, employee, [lunch.id]);

  expect(claim).toMatchObject({ submittedTotal: POUNDS_20, total: POUNDS_20 });
  expect(await readExpense(services, employee, lunch.id)).toMatchObject({
    total: { minor: 3150n },
    pays: POUNDS_20,
  });
  expect((await services.checks.approvalNotes(manager.ctx, [lunch.id])).get(lunch.id)).toEqual([
    "Pays £20.00 of £31.50",
  ]);
});

test("a limit per person pays for everyone the expense covers", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await setMealsLimit(services, { ...DAILY_20, basis: "per_person" });
  const lunch = await recordMeal(services, employee.ctx, { amount: "70.00", people: 3 });

  expect(await claimMeals(services, employee, [lunch.id])).toMatchObject({
    submittedTotal: { minor: 6000n, currency: "GBP" },
  });
});

test("the quote says what the selected expenses pay before the claim", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  await setMealsLimit(services, DAILY_20);
  const lunch = await recordMeal(services, employee.ctx, { amount: "15.00" });
  const dinner = await recordMeal(services, employee.ctx, { amount: "31.50", merchant: "Nando's" });

  expect(await services.checks.quoteClaim(employee.ctx, [lunch.id, dinner.id])).toEqual({
    total: POUNDS_20,
    cuts: [
      {
        expenseId: dinner.id,
        name: "Nando's",
        text: "You get £5.00 of £31.50. Meals pays up to £20.00 a day.",
      },
    ],
    refusal: null,
  });
});

test("a quote keeps the expenses' currency after the company changed its own", async ({
  orm,
  seed,
}) => {
  const employee = await expensesEmployee(orm, seed);
  const inPounds = expensesServices(orm);
  const inEuros = expensesServices(orm, undefined, { currency: "EUR" });
  const lunch = await recordMeal(inPounds, employee.ctx, { amount: "12.40" });
  const metro = await recordMeal(inEuros, employee.ctx, { amount: "8.00" });

  expect(await inEuros.checks.quoteClaim(employee.ctx, [lunch.id])).toEqual({
    total: { minor: 1240n, currency: "GBP" },
    cuts: [],
    refusal: null,
  });
  await expect(inEuros.checks.quoteClaim(employee.ctx, [lunch.id, metro.id])).rejects.toMatchObject(
    {
      code: "INVALID_INPUT",
      message: "These expenses are in different currencies. Claim each currency on its own.",
    },
  );
});

test("a quote refuses another person's expense without its amount, as submitting does", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const lunch = await recordMeal(services, employee.ctx);
  const refusal = "There is no such expense.";

  expect(await services.checks.quoteClaim(manager.ctx, [lunch.id])).toMatchObject({
    total: { minor: 0n },
    cuts: [],
    refusal,
  });
  await expect(claimMeals(services, manager, [lunch.id])).rejects.toThrow(refusal);
});

test("a quote refuses an expense already in a claim, as submitting does", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const lunch = await recordMeal(services, employee.ctx);
  await claimMeals(services, employee, [lunch.id]);
  const refusal = "An expense is already in a claim.";

  expect(await services.checks.quoteClaim(employee.ctx, [lunch.id])).toMatchObject({ refusal });
  await expect(claimMeals(services, employee, [lunch.id])).rejects.toThrow(refusal);
});

test("a quote refuses who may only read their expenses, as submitting does", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const lunch = await recordMeal(services, employee.ctx);
  const reader = { ...employee, ctx: readsOwnExpenses(orm, employee.id) };
  const refusal = "You are not allowed to claim these expenses.";

  expect(await services.checks.quoteClaim(reader.ctx, [lunch.id])).toMatchObject({ refusal });
  await expect(claimMeals(services, reader, [lunch.id])).rejects.toThrow(refusal);
});

test("two currencies are refused before anything else, by the quote and by submitting", async ({
  orm,
  seed,
}) => {
  const employee = await expensesEmployee(orm, seed);
  const inPounds = expensesServices(orm);
  const inEuros = expensesServices(orm, undefined, { currency: "EUR" });
  const claimed = await recordMeal(inPounds, employee.ctx);
  await claimMeals(inPounds, employee, [claimed.id]);
  const metro = await recordMeal(inEuros, employee.ctx);
  const ids = [claimed.id, metro.id];
  const refusal = "These expenses are in different currencies. Claim each currency on its own.";

  await expect(inEuros.checks.quoteClaim(employee.ctx, ids)).rejects.toThrow(refusal);
  await expect(claimMeals(inEuros, employee, ids)).rejects.toThrow(refusal);
});

test("a quote refuses more than 100 expenses, as submitting does", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);
  const ids = Array.from({ length: 101 }, () => crypto.randomUUID());
  const refusal = "Claim at most 100 expenses at a time.";

  await expect(services.checks.quoteClaim(employee.ctx, ids)).rejects.toThrow(refusal);
  await expect(claimMeals(services, employee, ids)).rejects.toThrow(refusal);
});

test("a paid claim uses up the day, and a claim that pays nothing is refused", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const { employee, manager } = await expensesTeam(orm, seed);
  await setMealsLimit(services, DAILY_20);
  const lunch = await recordMeal(services, employee.ctx, { amount: "20.00" });
  const claim = await claimMeals(services, employee, [lunch.id]);
  await decide(services, manager, decideAll(1, "approved"));
  await services.payouts.markPaid(
    finance.ctx,
    {
      claimIds: [claim.id],
      paidOn: "2026-12-16",
      method: "payroll",
      reference: null,
    },
    TODAY,
  );
  const dinner = await recordMeal(services, employee.ctx, { merchant: "Nando's" });
  const refusal = "This claim pays nothing: its limits are used up.";

  expect(await services.checks.quoteClaim(employee.ctx, [dinner.id])).toMatchObject({ refusal });
  await expect(claimMeals(services, employee, [dinner.id])).rejects.toThrow(refusal);
});

test("rejecting and withdrawing give an expense its full amount back", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  await setMealsLimit(services, { ...DAILY_20, basis: "per_expense" });
  const lunch = await recordMeal(services, employee.ctx, { amount: "31.50" });
  const dinner = await recordMeal(services, employee.ctx, { amount: "40.00", merchant: "Nando's" });
  const claim = await claimMeals(services, employee, [lunch.id, dinner.id]);

  await decide(services, manager, rejectLast(2, "Not a work dinner"));

  expect((await services.claims.readClaims(employee.ctx, [claim.id])).get(claim.id)).toMatchObject({
    status: "to_pay",
    total: POUNDS_20,
  });
  const views = await services.expenses.readExpenses(employee.ctx, [lunch.id, dinner.id]);
  const rejected = [...views.values()].find(({ status }) => status === "rejected")!;
  expect(rejected.pays).toBeNull();

  const again = await claimMeals(services, employee, [rejected.id]);
  await services.claims.withdrawClaim(employee.ctx, again.id);
  expect((await readExpense(services, employee, rejected.id)).pays).toBeNull();
});

test("approving only an expense that pays nothing closes the claim", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  await setMealsLimit(services, { ...DAILY_20, basis: "per_month" });
  const lunch = await recordMeal(services, employee.ctx, {
    amount: "20.00",
    spendDate: "2026-12-09",
  });
  const dinner = await recordMeal(services, employee.ctx, { amount: "9.00", merchant: "Nando's" });
  const claim = await claimMeals(services, employee, [lunch.id, dinner.id]);

  await decide(services, manager, [
    { position: 1, code: "rejected", comment: "Paid by card" },
    { position: 2, code: "approved", comment: undefined },
  ]);

  expect((await services.claims.readClaims(employee.ctx, [claim.id])).get(claim.id)).toMatchObject({
    status: "closed",
    total: { minor: 0n },
  });
});

test("the accounts file books what is paid, with VAT cut by the same share", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);
  const employee = await expensesEmployee(orm, seed);
  await setMealsLimit(services, DAILY_20);
  const lunch = await recordMeal(services, employee.ctx, { amount: "31.50" });
  await claimMeals(services, employee, [lunch.id]);

  const file = await services.lines.exportLines(finance.ctx, { employeeIds: [employee.id] });

  const [header, line] = file.text.split("\r\n").map((row) => row.split(","));
  const cell = (name: string) => line![header!.indexOf(name)];
  expect(["Net", "VAT", "Gross", "Receipt amount"].map(cell)).toEqual([
    "16.67",
    "3.33",
    "20.00",
    "31.50",
  ]);
});

function claimMeals(services: Services, employee: Person, expenseIds: string[]) {
  return services.claims.claimExpenses(employee.ctx, { expenseIds, title: null });
}

async function readExpense(services: Services, person: Person, id: string) {
  return (await services.expenses.readExpenses(person.ctx, [id])).get(id)!;
}

async function decide(services: Services, manager: Person, items: ReturnType<typeof decideAll>) {
  const [task] = (await services.tasks.listMyTasks(manager.ctx)).needsYou;
  await services.tasks.markDone(manager.ctx, task!.id, { result: { items, comment: null } });
}
