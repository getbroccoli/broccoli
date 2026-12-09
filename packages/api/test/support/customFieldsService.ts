import { todayInLondon } from "@broccoli/sdk/dates";
import type { Orm } from "@broccoli/sdk/db";
import type { RecordTypeRegistry } from "@broccoli/sdk/records";

import { createCustomFields } from "../../src/core/customFields";
import { createLogger } from "../../src/core/logger";
import { taskRecordType } from "../../src/core/tasks";
import { employeeRecordType } from "../../src/modules/employees";
import { employeesHandle } from "./employeesHandle";
import { notificationFlow } from "./notifications";
import { testTransactor } from "./testTransactor";

/** Custom fields declared by these modules, hosted on Employee, Task and `recordTypes`. */
export function customFieldsService(
  orm: Orm,
  modules: Parameters<typeof createCustomFields>[0]["modules"],
  recordTypes: RecordTypeRegistry = {},
) {
  return createCustomFields({
    orm,
    modules,
    processes: {
      fieldsInUse: (tx) =>
        notificationFlow(orm, { today: todayInLondon }).processes.fieldsInUse(tx),
    },
    employees: employeesHandle(orm),
    recordTypes: { employee: employeeRecordType(orm), task: taskRecordType(orm), ...recordTypes },
    logger: createLogger("silent"),
    transact: testTransactor(orm),
  });
}
