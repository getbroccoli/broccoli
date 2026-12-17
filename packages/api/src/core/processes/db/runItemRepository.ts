import { and, asc, eq, inArray } from "drizzle-orm";
import { ormOf, type Orm, type Tx } from "@getbroccoli/sdk/db";

import { processRunItems, processStepItemResults } from "./processRunItemsTable";

/** One item of a run, as stored. */
export interface RunItemRow {
  runId: string;
  position: number;
  recordType: string;
  recordId: string;
}

/** One item's answer in a run's outcome step, with the item it decides. */
export interface StepItemResultRow {
  runId: string;
  stepKey: string;
  position: number;
  recordType: string;
  recordId: string;
  code: "approved" | "rejected";
  comment: string | null;
  byEmployeeId: string;
  onBehalfOfEmployeeId: string | null;
}

/** A new item answer to store. */
export interface NewStepItemResult {
  runId: string;
  stepKey: string;
  position: number;
  code: "approved" | "rejected";
  comment: string | null;
  byEmployeeId: string;
  onBehalfOfEmployeeId: string | null;
}

/** A run's items and the per-item answers of its outcome step. */
export interface RunItemRepository {
  insertItems(items: readonly RunItemRow[]): Promise<void>;
  /** Each run's items, by run id, in position order. */
  findItems(runIds: readonly string[]): Promise<Map<string, RunItemRow[]>>;
  insertResults(results: readonly NewStepItemResult[]): Promise<void>;
  /** Each run's item results, by run id, in step and position order. */
  findResultsForRuns(runIds: readonly string[]): Promise<Map<string, StepItemResultRow[]>>;
}

export function runItemRepository(db: Orm | Tx): RunItemRepository {
  const orm = ormOf(db);
  return {
    async insertItems(items) {
      for (let start = 0; start < items.length; start += INSERT_BATCH_SIZE) {
        await orm.insert(processRunItems).values(items.slice(start, start + INSERT_BATCH_SIZE));
      }
    },

    async findItems(runIds) {
      if (runIds.length === 0) return new Map();
      const rows = await orm
        .select()
        .from(processRunItems)
        .where(inArray(processRunItems.runId, [...runIds]))
        .orderBy(asc(processRunItems.runId), asc(processRunItems.position));
      return Map.groupBy(rows, ({ runId }) => runId);
    },

    async insertResults(results) {
      if (results.length === 0) return;
      await orm.insert(processStepItemResults).values([...results]);
    },

    async findResultsForRuns(runIds) {
      if (runIds.length === 0) return new Map();
      const rows = await orm
        .select({
          runId: processStepItemResults.runId,
          stepKey: processStepItemResults.stepKey,
          position: processStepItemResults.position,
          recordType: processRunItems.recordType,
          recordId: processRunItems.recordId,
          code: processStepItemResults.code,
          comment: processStepItemResults.comment,
          byEmployeeId: processStepItemResults.byEmployeeId,
          onBehalfOfEmployeeId: processStepItemResults.onBehalfOfEmployeeId,
        })
        .from(processStepItemResults)
        .innerJoin(
          processRunItems,
          and(
            eq(processRunItems.runId, processStepItemResults.runId),
            eq(processRunItems.position, processStepItemResults.position),
          ),
        )
        .where(inArray(processStepItemResults.runId, [...runIds]))
        .orderBy(
          asc(processStepItemResults.runId),
          asc(processStepItemResults.stepKey),
          asc(processStepItemResults.position),
        );
      return Map.groupBy(
        rows.map((row) => ({ ...row, code: row.code as StepItemResultRow["code"] })),
        ({ runId }) => runId,
      );
    },
  };
}

/** Rows per insert, well below Postgres's limit of 65,535 parameters. */
const INSERT_BATCH_SIZE = 1_000;
