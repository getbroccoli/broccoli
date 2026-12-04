import type { Orm } from "@broccoli/sdk/db";

import { createCustomFields } from "../../src/core/customFields";
import { createLogger } from "../../src/core/logger";
import { employeeRecordType } from "../../src/modules/employees";
import { employeesHandle } from "./employeesHandle";
import { testTransactor } from "./testTransactor";

/** Custom fields declared by these modules, hosted on Employee. */
export function customFieldsService(
  orm: Orm,
  modules: Parameters<typeof createCustomFields>[0]["modules"],
) {
  return createCustomFields({
    orm,
    modules,
    employees: employeesHandle(orm),
    recordTypes: { employee: employeeRecordType(orm) },
    logger: createLogger("silent"),
    transact: testTransactor(orm),
  });
}
