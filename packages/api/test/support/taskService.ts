import type { Orm, Transact } from "@getbroccoli/sdk/db";

import { createLogger } from "../../src/core/logger";
import type { CustomFields } from "../../src/core/customFields";
import {
  createTaskFieldsService,
  createTaskService,
  type ReadOutcomeLabels,
} from "../../src/core/tasks";
import { testTransactor } from "./testTransactor";

type DecideApproval = Parameters<typeof createTaskService>[0]["decideApproval"];

export function taskService(
  orm: Orm,
  {
    transact = testTransactor(orm),
    outcomeLabels = () => Promise.resolve(new Map()),
    isRecordTypeComposed,
    decideApproval,
  }: {
    transact?: Transact;
    outcomeLabels?: ReadOutcomeLabels;
    isRecordTypeComposed?: (recordType: string) => boolean;
    /** The processes completion service that decides built-in approval tasks. */
    decideApproval?: DecideApproval;
  } = {},
) {
  return createTaskService({
    orm,
    transact,
    logger: createLogger("silent"),
    outcomeLabels,
    isRecordTypeComposed,
    decideApproval,
  });
}

/** Task custom field writes on `orm`, checked by these custom fields, with silent logs. */
export function taskFieldsService(orm: Orm, { customFields }: { customFields: CustomFields }) {
  return createTaskFieldsService({
    transact: testTransactor(orm),
    logger: createLogger("silent"),
    customFields,
  });
}
