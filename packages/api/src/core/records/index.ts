import { readFileSync } from "node:fs";
import type { Logger } from "@broccoli/sdk";
import type { Orm, Transact } from "@broccoli/sdk/db";
import { readSdl } from "@broccoli/sdk/graphql";
import type { RecordTypeRegistry } from "@broccoli/sdk/records";

import type { Resolvers } from "../graphql";
import { createRecordCloneService, createRecordHistoryReaderService } from "./app";
import { createResolvers } from "./graphql";

// Public values.
export {
  createRecordCloneService,
  createRecordHistoryReaderService,
  createRecordHistoryService,
  createRecordsHandle,
  createWriteModeService,
} from "./app";
export { changeReasonSchema, parseChangeReason, withReasonGuard } from "./domain";

// Public types.
export type { LoadedRecord, RecordChanged } from "./app";

/**
 * The shared record capabilities in the API: the history types, the `recordHistory` query and
 * cloning, for each record type the modules register.
 */
export function recordsManifest(
  { orm, transact, logger }: { orm: Orm; transact: Transact; logger: Logger },
  registry: RecordTypeRegistry,
): { name: string; typeDefs: string; resolvers: Resolvers } {
  return {
    name: "records",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(
      registry,
      createRecordHistoryReaderService(orm, registry),
      createRecordCloneService({ orm, transact, logger, registry }),
    ),
  };
}
