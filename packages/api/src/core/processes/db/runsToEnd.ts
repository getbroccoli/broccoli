import { and, eq, isNotNull, isNull, lt, max } from "drizzle-orm";
import { anyOf, type Orm } from "@getbroccoli/sdk/db";

import { processRuns, runVisits, startedOnScreen } from "./processRunsTable";

// The stored runs a person left, or a person or a public visitor let go idle, which their checks end.

/** A run that may end, with the task its open visit waits for, if any. */
export interface RunToEnd {
  id: string;
  taskId: string | null;
}

/** The runs a person or a public visitor started, in progress, whose latest visit is older than `before`; among these when given. */
export async function idleRunIds(
  orm: Orm,
  before: Date,
  among?: readonly string[],
): Promise<string[]> {
  const rows = await orm
    .select({ id: processRuns.id })
    .from(processRuns)
    .innerJoin(runVisits, eq(runVisits.runId, processRuns.id))
    .where(
      and(
        startedOnScreen(processRuns.startCause),
        eq(processRuns.status, "in_progress"),
        among && anyOf(processRuns.id, among),
      ),
    )
    .groupBy(processRuns.id)
    .having(lt(max(runVisits.visitedAt), before));
  return rows.map(({ id }) => id);
}

/** Each run's open visit's task, or null when its open page goes to its starter. */
export async function openTasksOf(orm: Orm, ids: readonly string[]): Promise<RunToEnd[]> {
  if (ids.length === 0) return [];
  const open = await orm
    .select({ id: runVisits.runId, taskId: runVisits.taskId })
    .from(runVisits)
    // Action visits keep no result either, but only a page's visit holds a task.
    .where(and(anyOf(runVisits.runId, ids), isNull(runVisits.result), isNotNull(runVisits.taskId)));
  const tasks = new Map(open.map(({ id, taskId }) => [id, taskId]));
  return ids.map((id) => ({ id, taskId: tasks.get(id) ?? null }));
}
