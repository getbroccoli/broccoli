import type { Orm } from "@getbroccoli/sdk/db";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";

import { createLogger } from "../../src/core/logger";
import { createRecordAttachmentService } from "../../src/core/records";
import { securityForWrite } from "../../src/modules/employees";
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
    securityForWrite,
    clock,
  });
}
