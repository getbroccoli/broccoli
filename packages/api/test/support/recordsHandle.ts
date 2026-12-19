import type { Orm } from "@getbroccoli/sdk/db";
import type { Records, RecordTypeRegistry } from "@getbroccoli/sdk/records";

import { createLabelService } from "../../src/core/labels";
import { createLogger } from "../../src/core/logger";
import {
  createRecordHistoryReaderService,
  createRecordsHandle,
  type RecordPortDependencies,
} from "../../src/core/records";
import {
  createEmployeesHandle,
  createRecordAuthorEmployees,
  createRecordPersonNames,
  securityForWrite,
} from "../../src/modules/employees";
import { agentConnectionService } from "./agentConnectionService";
import { fileStorage } from "./statelessServices";
import { testTransactor } from "./testTransactor";

export { withFormulaFields } from "../../src/core/records";

/** The records handle, reading history and attachments of `recordTypes`. */
export function recordsHandle(orm: Orm, recordTypes: RecordTypeRegistry = {}): Records {
  const logger = createLogger("silent");
  const transact = testTransactor(orm);
  const labels = createLabelService({ orm, recordTypes, logger, transact, securityForWrite });
  return createRecordsHandle(
    orm,
    () => recordTypes,
    {
      transact,
      logger,
      files: fileStorage,
      connections: agentConnectionService(orm),
      uploadKey: () => Promise.resolve("11".repeat(32)),
      securityForWrite,
    },
    fieldWritesUnwired,
    createEmployeesHandle({ orm }),
    () => labels,
    createRecordAuthorEmployees({ orm }),
  );
}

/** What a record port needs to export lists on `orm`, wired to real labels, history and names. */
export function recordExportDependencies(
  orm: Orm,
  recordTypes: RecordTypeRegistry,
): RecordPortDependencies {
  const logger = createLogger("silent");
  const labels = createLabelService({
    orm,
    recordTypes,
    logger,
    transact: testTransactor(orm),
    securityForWrite,
  });
  return {
    readEmployeeNames: createRecordPersonNames({ orm }),
    exportRecords: {
      readEmployeesByUser: createRecordAuthorEmployees({ orm }),
      readLabels: labels.list,
      reader: createRecordHistoryReaderService(orm, recordTypes),
      logger,
    },
  };
}

/** A test handle stands beside no custom fields service, so no test writes a field through it. */
const fieldWritesUnwired: Records["setFields"] = () =>
  Promise.reject(new Error("This records handle was built without custom fields."));
