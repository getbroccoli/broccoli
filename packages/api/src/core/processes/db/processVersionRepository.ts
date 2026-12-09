import { and, eq, exists, inArray, not, or } from "drizzle-orm";
import { anyOf, ormOf, type Orm, type Tx } from "@getbroccoli/sdk/db";

import { processes, processVersions } from "./processesTable";
import { keepsVisits, processRuns } from "./processRunsTable";

/** Reads process versions, published ones never changing. */
export interface ProcessVersionRepository {
  /** The versions among these ids, not yet parsed. */
  findVersions(ids: readonly string[]): Promise<StoredVersion[]>;
  /**
   * Once each, not yet parsed, with their process's key: each process's active version, the versions
   * of its runs in progress and these versions that queued work may still start runs of.
   */
  findVersionsInUse(
    pinnedIds: readonly string[],
  ): Promise<{ processKey: string; definition: unknown }[]>;
}

/** A stored version, its definition not yet parsed. */
export interface StoredVersion {
  id: string;
  version: number;
  schemaVersion: number;
  definition: unknown;
}

export function processVersionRepository(db: Orm | Tx): ProcessVersionRepository {
  const orm = ormOf(db);
  return {
    async findVersions(ids) {
      if (ids.length === 0) return [];
      return orm
        .select(VERSION_COLUMNS)
        .from(processVersions)
        .where(inArray(processVersions.id, [...ids]));
    },

    async findVersionsInUse(pinnedIds) {
      const runInProgress = orm
        .select({ id: processRuns.id })
        .from(processRuns)
        .where(
          and(
            eq(processRuns.processVersionId, processVersions.id),
            eq(processRuns.status, "in_progress"),
            // A module process's version is checked at startup, not read for record fields.
            not(keepsVisits(processRuns.id)),
          ),
        );
      return await orm
        .select({ processKey: processes.key, definition: processVersions.definition })
        .from(processVersions)
        .innerJoin(processes, eq(processes.id, processVersions.processId))
        .where(
          or(
            eq(processes.activeVersionId, processVersions.id),
            exists(runInProgress),
            // One array parameter, however many starts are queued.
            anyOf(processVersions.id, pinnedIds),
          ),
        );
    },
  };
}

/** A version's columns as `StoredVersion` keeps them. */
export const VERSION_COLUMNS = {
  id: processVersions.id,
  version: processVersions.version,
  schemaVersion: processVersions.definitionSchemaVersion,
  definition: processVersions.definition,
};
