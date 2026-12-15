import type { Orm } from "@getbroccoli/sdk/db";
import type { Records, RecordTypeRegistry } from "@getbroccoli/sdk/records";

import { createLabelService } from "../../src/core/labels";
import { createLogger } from "../../src/core/logger";
import { createRecordsHandle } from "../../src/core/records";
import { createEmployeesHandle, createRecordAuthorEmployees } from "../../src/modules/employees";
import { agentConnectionService } from "./agentConnectionService";
import { fileStorage } from "./statelessServices";
import { testTransactor } from "./testTransactor";

export { recordPortFixtures } from "./recordPortFixtures";

/** The records handle, reading history and attachments of `recordTypes`. */
export function recordsHandle(orm: Orm, recordTypes: RecordTypeRegistry = {}): Records {
  const logger = createLogger("silent");
  const transact = testTransactor(orm);
  const labels = createLabelService({ orm, recordTypes, logger, transact });
  return createRecordsHandle(
    orm,
    () => recordTypes,
    {
      transact,
      logger,
      files: fileStorage,
      connections: agentConnectionService(orm),
      uploadKey: () => Promise.resolve("11".repeat(32)),
    },
    fieldWritesUnwired,
    createEmployeesHandle({ orm }),
    () => labels,
    createRecordAuthorEmployees({ orm }),
  );
}

/** A test handle stands beside no custom fields service, so no test writes a field through it. */
const fieldWritesUnwired: Records["setFields"] = () =>
  Promise.reject(new Error("This records handle was built without custom fields."));
