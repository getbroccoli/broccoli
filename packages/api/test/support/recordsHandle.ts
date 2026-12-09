import type { Orm } from "@broccoli/sdk/db";
import type { Records, RecordTypeRegistry } from "@broccoli/sdk/records";

import { createLogger } from "../../src/core/logger";
import { createRecordsHandle } from "../../src/core/records";
import { agentConnectionService } from "./agentConnectionService";
import { fileStorage } from "./statelessServices";
import { testTransactor } from "./testTransactor";

/** The records handle, reading history and attachments of `recordTypes`. */
export function recordsHandle(orm: Orm, recordTypes: RecordTypeRegistry = {}): Records {
  return createRecordsHandle(orm, () => recordTypes, {
    transact: testTransactor(orm),
    logger: createLogger("silent"),
    files: fileStorage,
    connections: agentConnectionService(orm),
    uploadKey: () => Promise.resolve("11".repeat(32)),
  });
}
