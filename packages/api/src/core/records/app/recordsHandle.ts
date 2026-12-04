import type { Orm } from "@broccoli/sdk/db";
import type { Records, RecordTypeRegistry } from "@broccoli/sdk/records";

import { createRecordHistoryReaderService } from "./recordHistoryReaderService";
import { createRecordHistoryService } from "./recordHistoryService";
import { createWriteModeService } from "./writeModeService";

/**
 * The records handle other modules receive: history, with what the caller may not read hidden, and
 * write modes. `recordTypes` is read on each
 * history read, as it holds the record types of modules built after the handle.
 */
export function createRecordsHandle(orm: Orm, recordTypes: () => RecordTypeRegistry): Records {
  const history = createRecordHistoryService();
  const { writeModes, requireCreate } = createWriteModeService();
  return {
    // Hidden as GraphQL hides them, so a module reads no value its caller may not.
    readHistory: async (ctx, recordType, recordId, args) => {
      const reader = createRecordHistoryReaderService(orm, recordTypes());
      const page = await reader.readHistory(ctx, recordType, recordId, args);
      const lines = await reader.hideOutOfScopeReferences(
        ctx,
        page.edges.map(({ node }) => node),
      );
      return {
        ...page,
        edges: page.edges.map((edge, index) => ({ ...edge, node: lines[index]! })),
      };
    },
    writeModes,
    requireCreate,
    trusted: (tx) => ({
      appendHistory: (ctx, append) => history.append(ctx, tx, append),
      purgeHistory: (recordType) => history.purge(tx, recordType),
    }),
  };
}
