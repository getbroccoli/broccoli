import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import {
  actingAs,
  ADMIN,
  allowOldSpends,
  decideAll,
  expect,
  expensesEmployee,
  expensesServices,
  expensesTeam,
  financeEmployee,
  recordMeal,
  recordMileage,
  registeredProfiles,
  rejectLast,
  test,
} from "#test/support";

type Services = ReturnType<typeof expensesServices>;
type Person = Awaited<ReturnType<typeof expensesEmployee>>;

const TODAY = parseCalendarDate("2026-12-18")!;

test("adds up what is to claim, on its way and paid this year", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const finance = await financeEmployee(orm, seed);
  await allowOldSpends(services);
  await recordMeal(services, employee.ctx, { amount: "5.00", merchant: "Greggs" });
  await recordMeal(services, manager.ctx, { amount: "99.00", merchant: "Dishoom" });
  const paid = await claimMeal(services, employee, { amount: "10.00", merchant: "Pret" });
  await approve(services, manager, decideAll(1, "approved"));
  await pay(services, finance, paid.id, "2026-12-16");
  const lastYear = await claimMeal(services, employee, { amount: "20.00", merchant: "Leon" });
  await approve(services, manager, decideAll(1, "approved"));
  await pay(services, finance, lastYear.id, "2025-12-31");
  await claimMeal(services, employee, { amount: "7.00", merchant: "Itsu" });
  await approve(services, manager, rejectLast(1, "Paid by card"));
  await claimMeal(services, employee, { amount: "40.00", merchant: "Wagamama" });
  await approve(services, manager, decideAll(1, "approved"));
  await claimMeal(services, employee, { amount: "50.00", merchant: "Nando's" });

  expect(await services.totals.readOwnTotals(employee.ctx)).toEqual({
    toClaim: { total: { minor: 1200n, currency: "GBP" }, count: 2 },
    onItsWay: { total: { minor: 9000n, currency: "GBP" }, count: 2 },
    paid: { total: { minor: 1000n, currency: "GBP" }, count: 1 },
  });
});

test("adds up an unclaimed journey at the new rate and a rejected one at its old rate", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const journey = { spendDate: "2026-12-05", miles: "10.0" };
  const rejected = await recordMileage(services, employee.ctx, journey);
  await services.claims.claimExpenses(employee.ctx, { expenseIds: [rejected.id], title: null });
  await approve(services, manager, decideAll(1, "rejected", "Wrong day"));
  await recordMileage(services, employee.ctx, journey);

  await services.expenses.updateMileageRates(ADMIN, [
    { vehicle: "car_or_van", companyFirstPence: 65, companyAbovePence: 25 },
  ]);

  expect((await services.totals.readOwnTotals(employee.ctx)).toClaim).toEqual({
    total: { minor: 550n + 650n, currency: "GBP" },
    count: 2,
  });
});

test("leaves private expenses out for someone acting as the employee", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  await allowOldSpends(services);
  await recordMeal(services, employee.ctx, { amount: "5.00", merchant: "Greggs" });
  await claimMeal(services, employee, { amount: "7.00", merchant: "Itsu" });
  await approve(services, manager, rejectLast(1, "Paid by card"));
  const acting = actingAs(orm, {
    actor: ADMIN,
    employeeId: employee.id,
    definitions: registeredProfiles(),
  });

  expect((await services.totals.readOwnTotals(acting)).toClaim).toEqual({
    total: { minor: 700n, currency: "GBP" },
    count: 1,
  });
});

test("the employee sees who their claim waits for, until it is approved", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const { employee, manager } = await expensesTeam(orm, seed);
  const claim = await claimMeal(services, employee, {});
  const holders = () =>
    services.tasks.listOpenTaskHolders(employee.ctx, "expenses.Claim", [claim.id]);

  expect(await holders()).toEqual(
    new Map([[claim.id, { assigneeEmployeeId: manager.id, since: expect.any(Date) as Date }]]),
  );

  await approve(services, manager, decideAll(1, "approved"));

  expect(await holders()).toEqual(new Map());
  const [approved] = (await services.claims.readClaims(employee.ctx, [claim.id])).values();
  expect(approved).toMatchObject({
    approvedByEmployeeId: manager.id,
    approvedAt: expect.any(Date) as Date,
  });
});

async function claimMeal(
  services: Services,
  employee: Person,
  meal: NonNullable<Parameters<typeof recordMeal>[2]>,
) {
  const { id } = await recordMeal(services, employee.ctx, meal);
  return services.claims.claimExpenses(employee.ctx, { expenseIds: [id], title: null });
}

async function approve(services: Services, manager: Person, items: ReturnType<typeof decideAll>) {
  const [task] = (await services.tasks.listMyTasks(manager.ctx)).needsYou;
  await services.tasks.markDone(manager.ctx, task!.id, { result: { items, comment: null } });
}

function pay(services: Services, finance: Person, claimId: string, paidOn: string) {
  return services.payouts.markPaid(
    finance.ctx,
    { claimIds: [claimId], paidOn, method: "payroll", reference: null },
    TODAY,
  );
}
