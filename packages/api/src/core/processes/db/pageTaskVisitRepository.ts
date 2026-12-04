import { and, desc, eq, isNull } from "drizzle-orm";
import { anyOf, ormOf, type Orm, type Tx } from "@broccoli/sdk/db";

import { processRuns, runVisits } from "./processRunsTable";

/** The open page visits of module processes' runs that tasks give their assignees; trusted. */
export interface PageTaskVisitRepository {
  /** The run whose open visit this task gives its assignee; null for none. */
  findRunOfTask(taskId: string): Promise<string | null>;
  /** The run of the process in progress about the record, with its open visit; null for none. */
  findRunInProgress(
    processId: string,
    recordType: string,
    recordId: string,
  ): Promise<{ id: string; visit: number; stepKey: string; taskId: string | null } | null>;
  /** Whether any of these tasks gives its assignee a visit still open. */
  holdsOpenPage(taskIds: readonly string[]): Promise<boolean>;
  /** Links the open visit to the task that now gives it to its assignee. */
  setVisitTask(runId: string, visit: number, taskId: string): Promise<void>;
}

export function pageTaskVisitRepository(db: Orm | Tx): PageTaskVisitRepository {
  const orm = ormOf(db);
  return {
    async findRunOfTask(taskId) {
      const [visit] = await orm
        .select({ runId: runVisits.runId })
        .from(runVisits)
        .where(eq(runVisits.taskId, taskId));
      return visit?.runId ?? null;
    },

    async findRunInProgress(processId, recordType, recordId) {
      const [open] = await orm
        .select({
          id: processRuns.id,
          visit: runVisits.visit,
          stepKey: runVisits.stepKey,
          taskId: runVisits.taskId,
        })
        .from(processRuns)
        .innerJoin(runVisits, eq(runVisits.runId, processRuns.id))
        .where(
          and(
            eq(processRuns.processId, processId),
            eq(processRuns.recordType, recordType),
            eq(processRuns.recordId, recordId),
            eq(processRuns.status, "in_progress"),
            isNull(runVisits.result),
          ),
        )
        .orderBy(desc(runVisits.visit))
        .limit(1);
      return open ?? null;
    },

    async holdsOpenPage(taskIds) {
      if (taskIds.length === 0) return false;
      const [open] = await orm
        .select({ visit: runVisits.visit })
        .from(runVisits)
        .where(and(anyOf(runVisits.taskId, taskIds), isNull(runVisits.result)))
        .limit(1);
      return open !== undefined;
    },

    async setVisitTask(runId, visit, taskId) {
      await orm
        .update(runVisits)
        .set({ taskId })
        .where(and(eq(runVisits.runId, runId), eq(runVisits.visit, visit)));
    },
  };
}
