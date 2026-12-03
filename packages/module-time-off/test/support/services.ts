import type { Orm, Transact } from "@broccoli/sdk/db";
import {
  demoService as coreDemoService,
  employeeServices as coreEmployeeServices,
  finishSelfHostedSetup as coreFinishSelfHostedSetup,
  importServices as coreImportServices,
  type ModuleTestParts,
  type SetupChoices,
  systemService as coreSystemService,
} from "@broccoli/api/testing";

import { timeOffTestParts } from "./timeOffParts";
import { deleteAllEmployees, transactWithTimeOffEvents } from "./timeOffService";

/** What time off adds to the imports, setup, the demo and a workspace reset, as startup composes it. */
export function timeOffModuleParts(orm: Orm): ModuleTestParts {
  const parts = timeOffTestParts(orm);
  return {
    transact: transactWithTimeOffEvents(orm),
    setupParts: [parts.setup],
    demoParts: [parts.demo],
    deleteAllEmployees: deleteAllEmployees(orm),
  };
}

/** Every employee service on `orm`, whose committed events reach time off. */
export function employeeServices(
  orm: Orm,
  { transact = transactWithTimeOffEvents(orm) }: { transact?: Transact } = {},
) {
  return coreEmployeeServices(orm, { transact });
}

/** The import services on `orm`, with time off's setup and demo parts. */
export function importServices(
  orm: Orm,
  options: Omit<NonNullable<Parameters<typeof coreImportServices>[1]>, keyof ModuleTestParts> = {},
) {
  return coreImportServices(orm, { ...options, ...timeOffModuleParts(orm) });
}

/** The system service on `orm`, whose reset clears time off too. */
export function systemService(
  orm: Orm,
  options: Omit<NonNullable<Parameters<typeof coreSystemService>[1]>, keyof ModuleTestParts> = {},
) {
  return coreSystemService(orm, { ...options, ...timeOffModuleParts(orm) });
}

/** The demo service on `orm`, whose exit clears time off too. */
export function demoService(orm: Orm) {
  return coreDemoService(orm, timeOffModuleParts(orm));
}

/** Finishes the account step with the real owner and import operations, turning time off on as chosen. */
export function finishSelfHostedSetup(orm: Orm, choices: Partial<SetupChoices> = {}) {
  return coreFinishSelfHostedSetup(orm, choices, timeOffModuleParts(orm));
}
