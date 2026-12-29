import type { Orm } from "@getbroccoli/sdk/db";
import type { Records, RecordTypeRegistry } from "@getbroccoli/sdk/records";

import { createLabelService } from "../../src/core/labels";
import { createLogger } from "../../src/core/logger";
import {
  createRecordHistoryReaderService,
  createRecordCreateService,
  createRecordImportService,
  createRecordsHandle,
  type RecordImportInputs,
  type RecordImportService,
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
import { registeredProfiles } from "./testProfiles";

/** The records handle, reading history and attachments of `recordTypes`, writing custom fields with `setFields`. */
export function recordsHandle(
  orm: Orm,
  recordTypes: RecordTypeRegistry = {},
  setFields: Records["setFields"] = fieldWritesUnwired,
): Records {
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
    { setFields, readCustomFields: fieldReadsUnwired },
    createEmployeesHandle({ orm, profiles: registeredProfiles }),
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

/** A test handle stands beside no custom fields service, so no test reads or writes a field through it. */
const fieldWritesUnwired: Records["setFields"] = () =>
  Promise.reject(new Error("This records handle was built without custom fields."));
const fieldReadsUnwired: Records["readCustomFields"] = () =>
  Promise.reject(new Error("This records handle was built without custom fields."));

/** The spreadsheet import of `recordTypes` on `orm`, in a company that pays in GBP. */
export function recordImportService(
  orm: Orm,
  recordTypes: RecordTypeRegistry,
  imports: Omit<RecordImportInputs, "employees">,
): RecordImportService {
  const employees = createEmployeesHandle({ orm, profiles: registeredProfiles });
  const logger = createLogger("silent");
  return createRecordImportService({
    registry: recordTypes,
    creates: createRecordCreateService({
      recordTypes: () => recordTypes,
      employees,
      logger,
      securityForWrite,
    }),
    transact: testTransactor(orm),
    logger,
    companyCurrency: { read: () => Promise.resolve("GBP") },
    employees,
    ...imports,
  });
}
