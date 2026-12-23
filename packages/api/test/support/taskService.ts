import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { RecordType } from "@getbroccoli/sdk/records";

import { createLogger } from "../../src/core/logger";
import type { CustomFields } from "../../src/core/customFields";
import { readableAmong, registrationOf } from "../../src/core/records";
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
    recordTypes = {},
  }: {
    transact?: Transact;
    outcomeLabels?: ReadOutcomeLabels;
    isRecordTypeComposed?: (recordType: string) => boolean;
    /** The processes completion service that decides built-in approval tasks. */
    decideApproval?: DecideApproval;
    /** The record types whose task holders a caller who reads the record may see. */
    recordTypes?: Parameters<typeof registrationOf>[0];
  } = {},
) {
  return createTaskService({
    orm,
    transact,
    logger: createLogger("silent"),
    outcomeLabels,
    isRecordTypeComposed,
    decideApproval,
    readableRecords: (ctx, recordType, ids) =>
      readableAmong(ctx, registrationOf(recordTypes, recordType as RecordType), ids),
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
