import type { Orm } from "@broccoli/sdk/db";
import type { RecordTypeRegistry } from "@broccoli/sdk/records";

import { createLogger } from "../../src/core/logger";
import { createRecordAttachmentService } from "../../src/core/records";
import { agentConnectionService } from "./agentConnectionService";
import { fileStorage } from "./statelessServices";
import { testTransactor } from "./testTransactor";

/** Core's attachment service with the module's actual record types. */
export function recordAttachmentService(
  orm: Orm,
  registry: RecordTypeRegistry,
  clock?: () => Date,
) {
  return createRecordAttachmentService({
    orm,
    registry,
    transact: testTransactor(orm),
    logger: createLogger("silent"),
    files: fileStorage,
    connections: agentConnectionService(orm),
    uploadKey: () => Promise.resolve("11".repeat(32)),
    clock,
  });
}
