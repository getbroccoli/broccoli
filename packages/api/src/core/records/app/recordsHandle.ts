import type { Orm } from "@broccoli/sdk/db";
import type { Records, RecordTypeRegistry } from "@broccoli/sdk/records";

import { createRecordHistoryReaderService } from "./recordHistoryReaderService";
import { createRecordHistoryService } from "./recordHistoryService";
import { createWriteModeService } from "./writeModeService";

/**
 * The records handle other modules receive: history and write modes. `recordTypes` is read on each
 * history read, as it holds the record types of modules built after the handle.
 */
export function createRecordsHandle(orm: Orm, recordTypes: () => RecordTypeRegistry): Records {
  const history = createRecordHistoryService();
  const { writeModes, requireCreate } = createWriteModeService();
  return {
    readHistory: (ctx, recordType, recordId, args) =>
      createRecordHistoryReaderService(orm, recordTypes()).readHistory(
        ctx,
        recordType,
        recordId,
        args,
      ),
    writeModes,
    requireCreate,
    trusted: (tx) => ({
      appendHistory: (ctx, append) => history.append(ctx, tx, append),
      purgeHistory: (recordType) => history.purge(tx, recordType),
    }),
  };
}
