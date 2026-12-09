import type { Orm, Transact } from "@getbroccoli/sdk/db";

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
export function taskFieldsService(orm: Orm, { customFields }: { customFields: CustomFields }) {
  return createTaskFieldsService({
    transact: testTransactor(orm),
    logger: createLogger("silent"),
    customFields,
  });
}
