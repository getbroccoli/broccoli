import type { Orm } from "@getbroccoli/sdk/db";

import { createLogger } from "../../src/core/logger";
import { createDocumentService } from "../../src/modules/documents";
import { fileStorage } from "./statelessServices";
import { testTransactor } from "./testTransactor";

/** The documents service with test defaults; pass `clock` to fix its timestamps. */
export function documentService(orm: Orm, clock?: () => Date) {
  return createDocumentService({
    orm,
    transact: testTransactor(orm),
    logger: createLogger("silent"),
    files: fileStorage,
    clock,
  });
}
