import { onTestFinished, vi } from "vitest";
import { type Orm, sql } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  decideAll,
  employeeServices,
  expect,
  expensesEmployee,
  expensesServices,
  expensesTeam,
  OWNER,
  recordMeal,
  signedIn,
  test,
} from "#test/support";

test("a claim sent the day after Sam leaves goes to his manager Priya", async ({ orm, seed }) => {
  vi.setSystemTime(new Date("2026-12-18T12:00:00Z"));
  onTestFinished(() => void vi.useRealTimers());
  const services = expensesServices(orm);
  const ana = await expensesEmployee(orm, seed, { firstName: "Ana" });
  const sam = await expensesEmployee(orm, seed, { firstName: "Sam" });
  const priya = await expensesEmployee(orm, seed, { firstName: "Priya" });
  await seed.manager(ana.id, sam.id);
  await seed.manager(sam.id, priya.id);
  await employeeServices(orm).updateEmployee(OWNER, { id: sam.id, endDate: "2026-12-17" });

  await claimLunch(services, ana.ctx);

  expect(await waitingOn(services, priya.ctx)).toHaveLength(1);
  expect(await waitingOn(services, sam.ctx)).toEqual([]);
});

test("a claim waiting on the old manager moves to the new one", async ({ orm, seed }) => {
  const { services, employee, manager, people } = await waitingClaim(orm, seed);
  const newManager = await expensesEmployee(orm, seed, { firstName: "Priya" });

  await people.setManagers(OWNER, { employeeIds: [employee.id], managerId: newManager.id });

  expect(await waitingOn(services, manager.ctx)).toEqual([]);
  expect(await waitingOn(services, newManager.ctx)).toEqual([
    {
      title: "Aisha Begum's claim: Client lunch",
      description: "1 expense · £30.00. Approve or reject it.",
    },
  ]);
  const { resolvedRecently } = await services.tasks.listMyTasks(manager.ctx);
  expect(resolvedRecently).toMatchObject([
    { status: "cancelled", cancelReason: "Aisha's manager changed." },
  ]);
});

test("the new manager decides the claim that moved", async ({ orm, seed }) => {
  const { services, employee, people, claim } = await waitingClaim(orm, seed);
  const newManager = await expensesEmployee(orm, seed);
  await people.setManagers(OWNER, { employeeIds: [employee.id], managerId: newManager.id });

  await decide(services, newManager.ctx);

  const claims = await services.claims.readClaims(employee.ctx, [claim.id]);
  expect(claims.get(claim.id)).toMatchObject({ status: "to_pay" });
});

test("the old manager cannot decide a claim that moved", async ({ orm, seed }) => {
  const { services, employee, manager, people } = await waitingClaim(orm, seed);
  const newManager = await expensesEmployee(orm, seed);
  const [task] = (await services.tasks.listMyTasks(manager.ctx)).needsYou;
  await people.setManagers(OWNER, { employeeIds: [employee.id], managerId: newManager.id });

  await expect(
    services.tasks.markDone(manager.ctx, task!.id, {
      result: { items: decideAll(1, "approved"), comment: null },
    }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
});

test("with no new manager, the claim goes to the owner, as a new one would", async ({
  orm,
  seed,
}) => {
  const { services, employee, manager, people, owner } = await waitingClaim(orm, seed);

  await people.setManagers(OWNER, { employeeIds: [employee.id], managerId: null });

  expect(await waitingOn(services, manager.ctx)).toEqual([]);
  expect(await waitingOn(services, owner.ctx)).toHaveLength(1);
});

test("deleting the manager moves their waiting claims to the owner", async ({ orm, seed }) => {
  const { services, manager, people, owner } = await waitingClaim(orm, seed);

  await people.deleteEmployee(OWNER, { id: manager.id });

  expect(await waitingOn(services, owner.ctx)).toHaveLength(1);
});

test("a claim the owner decides because there was no manager stays with them", async ({
  orm,
  seed,
}) => {
  const services = expensesServices(orm);
  const owner = await workspaceOwner(orm, seed);
  const employee = await expensesEmployee(orm, seed);
  const manager = await expensesEmployee(orm, seed);
  const people = employeeServices(orm, { transact: services.transact });
  await claimLunch(services, employee.ctx);

  await people.setManagers(OWNER, { employeeIds: [employee.id], managerId: manager.id });

  expect(await waitingOn(services, owner.ctx)).toHaveLength(1);
  expect(await waitingOn(services, manager.ctx)).toEqual([]);
});

test("a decided claim and a colleague's claim stay where they are", async ({ orm, seed }) => {
  const { services, employee, manager, people, claim } = await waitingClaim(orm, seed);
  await decide(services, manager.ctx);
  const colleague = await expensesEmployee(orm, seed);
  await people.setManagers(OWNER, { employeeIds: [colleague.id], managerId: manager.id });
  await claimLunch(services, colleague.ctx);
  const newManager = await expensesEmployee(orm, seed);

  await people.setManagers(OWNER, { employeeIds: [employee.id], managerId: newManager.id });

  expect(await waitingOn(services, newManager.ctx)).toEqual([]);
  expect(await waitingOn(services, manager.ctx)).toHaveLength(1);
  const claims = await services.claims.readClaims(employee.ctx, [claim.id]);
  expect(claims.get(claim.id)).toMatchObject({ status: "to_pay" });
});

test("a decision and a manager change at once leave one of them, never a stuck claim", async ({
  orm,
  seed,
}) => {
  const { services, employee, manager, people, claim } = await waitingClaim(orm, seed);
  const newManager = await expensesEmployee(orm, seed);

  const [decision, change] = await Promise.allSettled([
    decide(services, manager.ctx),
    people.setManagers(OWNER, { employeeIds: [employee.id], managerId: newManager.id }),
  ]);

  expect(change.status).toBe("fulfilled");
  const claims = await services.claims.readClaims(employee.ctx, [claim.id]);
  const waiting = await waitingOn(services, newManager.ctx);
  expect([claims.get(claim.id)?.status, waiting.length]).toEqual(
    decision.status === "fulfilled" ? ["to_pay", 0] : ["submitted", 1],
  );
});

test("a manager change does not wait for someone who holds the claim, so neither blocks the other", async ({
  orm,
  seed,
}) => {
  const { services, employee, people, claim } = await waitingClaim(orm, seed);
  const newManager = await expensesEmployee(orm, seed);

  await orm.transaction(async (tx) => {
    // Ends the hold, and fails the test, when the manager change waits for it.
    await tx.execute(sql`set local idle_in_transaction_session_timeout = '5s'`);
    await tx.execute(sql`select 1 from expense_claims where id = ${claim.id} for update`);
    await people.setManagers(OWNER, { employeeIds: [employee.id], managerId: newManager.id });
  });

  expect(await waitingOn(services, newManager.ctx)).toHaveLength(1);
});

test("withdrawing a claim while its manager changes leaves the new manager no task", async ({
  orm,
  seed,
}) => {
  const { services, employee, people, claim } = await waitingClaim(orm, seed);
  const newManager = await expensesEmployee(orm, seed);

  // Both queue for the held task, the manager change first, so the withdrawal finds it replaced.
  const both = await orm.transaction(async (tx) => {
    await tx.execute(sql`select 1 from tasks for update`);
    const changing = people.setManagers(OWNER, {
      employeeIds: [employee.id],
      managerId: newManager.id,
    });
    await expect.poll(() => countWaitingForLocks(orm)).toBe(1);
    const withdrawing = services.claims.withdrawClaim(employee.ctx, claim.id);
    await expect.poll(() => countWaitingForLocks(orm)).toBe(2);
    return { settled: Promise.allSettled([changing, withdrawing]) };
  });

  expect(await both.settled).toMatchObject([{ status: "fulfilled" }, { status: "fulfilled" }]);
  const claims = await services.claims.readClaims(employee.ctx, [claim.id]);
  expect(claims.get(claim.id)?.status).toBe("withdrawn");
  expect(await waitingOn(services, newManager.ctx)).toEqual([]);
});

type Seed = Parameters<typeof expensesTeam>[1];
type Services = ReturnType<typeof expensesServices>;

/** Aisha's claim, waiting on her manager Rachel, in a workspace with an owner. */
async function waitingClaim(orm: Orm, seed: Seed) {
  const services = expensesServices(orm);
  const owner = await workspaceOwner(orm, seed);
  const { employee, manager } = await expensesTeam(orm, seed);
  const claim = await claimLunch(services, employee.ctx);
  const people = employeeServices(orm, { transact: services.transact });
  return { services, owner, employee, manager, claim, people };
}

/** Olivia, who owns the workspace and decides for those without a manager. */
async function workspaceOwner(orm: Orm, seed: Seed) {
  const { user } = await seed.owner();
  const { id } = await seed.employee({ firstName: "Olivia", userId: user!.userId });
  return { id, ctx: signedIn(orm, { employeeId: id, profiles: ["EMPLOYEE", "OWNER"] }) };
}

async function claimLunch(services: Services, ctx: SecurityContext) {
  const lunch = await recordMeal(services, ctx);
  return services.claims.claimExpenses(ctx, { expenseIds: [lunch.id], title: "Client lunch" });
}

async function decide(services: Services, ctx: SecurityContext) {
  const [task] = (await services.tasks.listMyTasks(ctx)).needsYou;
  await services.tasks.markDone(ctx, task!.id, {
    result: { items: decideAll(1, "approved"), comment: null },
  });
}

async function waitingOn(services: Services, ctx: SecurityContext) {
  const { needsYou } = await services.tasks.listMyTasks(ctx);
  return needsYou.map(({ title, description }) => ({ title, description }));
}

async function countWaitingForLocks(orm: Orm): Promise<number> {
  const { rows } = await orm.execute<{ waiting: number }>(sql`
    select count(*)::int as waiting from pg_stat_activity
    where datname = current_database() and wait_event_type = 'Lock'
  `);
  return rows[0]!.waiting;
}
