import { todayInLondon } from "@getbroccoli/sdk/dates";
import type { Orm } from "@getbroccoli/sdk/db";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";

import { createLogger } from "../../src/core/logger";
import { taskRecordType } from "../../src/core/tasks";
import { employeeRecordType, securityForWrite } from "../../src/modules/employees";
import { createCustomFieldsWithProfileHistory } from "../../src/modules/permissions";
import { employeesHandle } from "./employeesHandle";
import { notificationFlow } from "./notifications";
import { testTransactor } from "./testTransactor";

type FieldsInUse = Parameters<
  typeof createCustomFieldsWithProfileHistory
>[0]["processes"]["fieldsInUse"];

/**
 * Custom fields declared by these modules, hosted on Employee, Task and `recordTypes`; the stored
 * processes and `moduleProcessUses` use their fields.
 */
export function customFieldsService(
  orm: Orm,
  modules: Parameters<typeof createCustomFieldsWithProfileHistory>[0]["modules"],
  recordTypes: RecordTypeRegistry = {},
  moduleProcessUses: Awaited<ReturnType<FieldsInUse>> = [],
) {
  return createCustomFieldsWithProfileHistory({
    orm,
    modules,
    processes: {
      fieldsInUse: async (tx) => [
        ...(await notificationFlow(orm, { today: todayInLondon }).processes.fieldsInUse(tx)),
        ...moduleProcessUses,
      ],
    },
    employees: employeesHandle(orm),
    recordTypes: { employee: employeeRecordType(orm), task: taskRecordType(orm), ...recordTypes },
    logger: createLogger("silent"),
    transact: testTransactor(orm),
    securityForWrite,
  });
}
