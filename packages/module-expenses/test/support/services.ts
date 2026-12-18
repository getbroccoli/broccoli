import type { Orm } from "@getbroccoli/sdk/db";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";
import {
  createLogger,
  recordsHandle,
  registeredProfiles,
  signedIn,
  testTransactor,
  type TestSeed,
} from "@getbroccoli/api/testing";

import {
  createCategoryService,
  createClaimService,
  createExpenseService,
  EXPENSE_RECORD_TYPE,
  expenseRecordType,
} from "../../src/app";

/** The expenses services on `orm`, in a GBP company, with the expense record type registered. */
export function expensesServices(orm: Orm) {
  const registry: RecordTypeRegistry = { [EXPENSE_RECORD_TYPE]: expenseRecordType(orm) };
  const deps = {
    orm,
    transact: testTransactor(orm),
    logger: createLogger("silent"),
    records: recordsHandle(orm, registry),
    companyCurrency: { read: () => Promise.resolve("GBP") },
  };
  return {
    records: deps.records,
    categories: createCategoryService(deps),
    expenses: createExpenseService(deps),
    claims: createClaimService(deps),
  };
}

/** A new employee signed in with the everyday profile, which carries the expenses grants. */
export async function expensesEmployee(orm: Orm, seed: TestSeed) {
  const { id } = await seed.employee();
  return {
    id,
    ctx: signedIn(orm, {
      employeeId: id,
      profiles: ["EMPLOYEE"],
      definitions: registeredProfiles(),
    }),
  };
}
