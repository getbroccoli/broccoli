import type { Orm } from "@getbroccoli/sdk/db";
import type { Records, RecordTypeRegistry } from "@getbroccoli/sdk/records";

import { createLogger } from "../../src/core/logger";
import { createRecordsHandle } from "../../src/core/records";
import { createEmployeesHandle } from "../../src/modules/employees";
import { agentConnectionService } from "./agentConnectionService";
import { fileStorage } from "./statelessServices";
import { testTransactor } from "./testTransactor";

/** The records handle, reading history and attachments of `recordTypes`. */
export function recordsHandle(orm: Orm, recordTypes: RecordTypeRegistry = {}): Records {
  return createRecordsHandle(
    orm,
    () => recordTypes,
    {
      transact: testTransactor(orm),
      logger: createLogger("silent"),
      files: fileStorage,
      connections: agentConnectionService(orm),
      uploadKey: () => Promise.resolve("11".repeat(32)),
    },
    fieldWritesUnwired,
    createEmployeesHandle({ orm }),
  );
}

/** A test handle stands beside no custom fields service, so no test writes a field through it. */
const fieldWritesUnwired: Records["setFields"] = () =>
  Promise.reject(new Error("This records handle was built without custom fields."));
