import type { Orm } from "@broccoli/sdk/db";
import type { Records, RecordTypeRegistry } from "@broccoli/sdk/records";

import { createRecordsHandle } from "../../src/core/records";

/** The records handle, reading history of `recordTypes`. */
export function recordsHandle(orm: Orm, recordTypes: RecordTypeRegistry = {}): Records {
  return createRecordsHandle(orm, () => recordTypes);
}
