import { and, eq, sql, type SQL } from "drizzle-orm";
import { ApplicationError } from "@getbroccoli/sdk";
import type { Orm, OrmTransaction } from "@getbroccoli/sdk/db";

import { processRuns } from "./processRunsTable";
import { processes } from "./processesTable";
import type { StoredProcess } from "./processRepository";

/** The records among these with a run of the process that also meets `condition`. */
export async function findRecordsWithRunsWhere(
  orm: Orm | OrmTransaction,
  {
    processId,
    recordType,
    recordIds,
  }: { processId: string; recordType: string; recordIds: readonly string[] },
  condition?: SQL,
): Promise<Set<string>> {
  if (recordIds.length === 0) return new Set();
  const rows = await orm
    .selectDistinct({ recordId: processRuns.recordId })
    .from(processRuns)
    .where(
      and(
        eq(processRuns.processId, processId),
        eq(processRuns.recordType, recordType),
        sql`${processRuns.recordId} = any(${sql.param([...recordIds])}::text[])`,
        condition,
      ),
    );
  return new Set(rows.map(({ recordId }) => recordId));
}

type ProcessWithVersionRow = {
  process: typeof processes.$inferSelect;
  version: StoredProcess["activeVersion"];
};

export function toStoredProcess({ process, version }: ProcessWithVersionRow): StoredProcess {
  const { id, key, name, description, turnedOnAt, builtIn } = process;
  return { id, key, name, description, turnedOnAt, builtIn, activeVersion: version };
}

export function runInProgress(): ApplicationError {
  return new ApplicationError(
    "CONFLICT",
    "This record already has a run of this process in progress.",
  );
}
