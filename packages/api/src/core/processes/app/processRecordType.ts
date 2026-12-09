import { parseUuid } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";

import { processRepository } from "../db";

/** How a process's history is read: by whoever manages the workspace, as for the process. */
export function processRecordType(orm: Orm): RecordTypeRegistration {
  const loadProcesses = async (ids: readonly string[]) =>
    new Map((await processRepository(orm).findProcessesByIds(ids)).map((p) => [p.id, p]));
  return {
    graphqlType: "Process",
    canonicalId: parseUuid,
    loadRecords: loadProcesses,
    readableIds: async (ctx, ids) =>
      ctx.can("MANAGE_WORKSPACE") ? new Set((await loadProcesses(ids)).keys()) : new Set(),
  };
}
