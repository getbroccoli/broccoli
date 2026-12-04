import type { Orm, Transact } from "@broccoli/sdk/db";

import { createLogger } from "../../src/core/logger";
import type { CustomFields } from "../../src/core/customFields";
import { createTaskFieldsService, createTaskService } from "../../src/core/tasks";
import { testTransactor } from "./testTransactor";

export function taskService(
  orm: Orm,
  { transact = testTransactor(orm) }: { transact?: Transact } = {},
) {
  return createTaskService({ orm, transact, logger: createLogger("silent") });
}

/** Task custom field writes on `orm`, checked by these custom fields, with silent logs. */
export function taskFieldsService(
  orm: Orm,
  {
    customFields,
    transact = testTransactor(orm),
  }: { customFields: CustomFields; transact?: Transact },
) {
  return createTaskFieldsService({ transact, logger: createLogger("silent"), customFields });
}
