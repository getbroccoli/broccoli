import { readFileSync } from "node:fs";

import type { Orm, Transact } from "@broccoli/sdk/db";
import type { Logger } from "@broccoli/sdk";
import { readSdl } from "@broccoli/sdk/graphql";
import type { Resolvers } from "../graphql";
import { collectRegistrations } from "../../utils";
import {
  createRecordCloneService,
  createRecordHistoryReaderService,
  type RecordTypeRegistry,
} from "./app";
import { createResolvers } from "./graphql";

// Public values.
export {
  createRecordCloneService,
  createRecordHistoryReaderService,
  createRecordHistoryService,
  createWriteModeService,
} from "./app";
export { authorOf, changeReasonSchema, parseChangeReason } from "./domain";

// Public types.
export type {
  LoadedRecord,
  RecordChanged,
  RecordProcessCapabilities,
  RecordTypeRegistration,
  RecordTypeRegistry,
  WriteMode,
} from "./app";
export type {
  CauseKinds,
  FieldChange,
  HistoryAppend,
  HistoryAuthor,
  HistoryLine,
  RecordOperation,
  RecordType,
  RecordTypes,
} from "./domain";

/**
 * The shared record capabilities in the API: the history types, the `recordHistory` query and
 * cloning, for each record type the modules register.
 */
export function recordsManifest(
  { orm, transact, logger }: { orm: Orm; transact: Transact; logger: Logger },
  modules: readonly { recordTypes?: RecordTypeRegistry }[],
): { name: string; typeDefs: string; resolvers: Resolvers } {
  const registry: RecordTypeRegistry = collectRegistrations(
    "record type",
    modules.flatMap(({ recordTypes }) => (recordTypes ? [recordTypes] : [])),
  );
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
