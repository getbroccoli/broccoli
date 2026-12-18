import { randomUUID } from "node:crypto";

import type { Orm } from "@getbroccoli/sdk/db";
import { todayInLondon } from "@getbroccoli/sdk/dates";
import {
  approvalService,
  createLogger,
  employeeRecordType,
  employeesHandle,
  processService,
  recordsHandle,
  registeredProfiles,
  signedIn,
  taskService,
  transactWithApprovals,
  type TestSeed,
} from "@getbroccoli/api/testing";

import {
  createCategoryService,
  createClaimService,
  createExpenseService,
  expensesRecordTypes,
  finishClaimApprovals,
} from "../../src/app";

/**
 * The expenses services on `orm`, in a GBP company, with the expense, claim and employee record
 * types registered and claims finished by their approval before the commit, as in the server.
 */
export function expensesServices(orm: Orm) {
  const recordTypes = { ...expensesRecordTypes(orm), employee: employeeRecordType(orm) };
  const today = todayInLondon;
  const transact = transactWithApprovals(orm, { today, recordTypes }, (tx, events) =>
    finishClaims(tx, events),
  );
  const processes = processService(orm, { today, transact, recordTypes });
  const deps = {
    orm,
    transact,
    logger: createLogger("silent"),
    records: recordsHandle(orm, recordTypes),
    companyCurrency: { read: () => Promise.resolve("GBP") },
    approvals: approvalService(orm, { today, transact, recordTypes }),
    employees: employeesHandle(orm),
  };
  const finishClaims = finishClaimApprovals(deps);
  const claims = createClaimService(deps);
  return {
    records: deps.records,
    categories: createCategoryService(deps),
    expenses: createExpenseService(deps),
    claims,
    tasks: taskService(orm, {
      transact,
      decideApproval: (ctx, tx, input) => processes.decideApproval(ctx, tx, input),
    }),
  };
}

/**
 * A new employee with a login, signed in with the everyday profile, which carries the expenses
 * grants; with nobody else to approve, they decide their own claims.
 */
export async function expensesEmployee(
  orm: Orm,
  seed: TestSeed,
  name: { firstName?: string; lastName?: string } = {},
) {
  const login = await seed.user({ email: `${randomUUID()}@example.com` });
  const { id } = await seed.employee({ ...name, userId: login.id });
  return {
    id,
    ctx: signedIn(orm, {
      employeeId: id,
      profiles: ["EMPLOYEE"],
      definitions: registeredProfiles(),
    }),
  };
}

/** Aisha and her line manager Rachel, both with the everyday profile. */
export async function expensesTeam(orm: Orm, seed: TestSeed) {
  const employee = await expensesEmployee(orm, seed, { firstName: "Aisha", lastName: "Begum" });
  const manager = await expensesEmployee(orm, seed, { firstName: "Rachel", lastName: "Doyle" });
  await seed.manager(employee.id, manager.id);
  return { employee, manager };
}
