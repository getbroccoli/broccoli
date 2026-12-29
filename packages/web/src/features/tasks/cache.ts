import type { ApolloCache } from "@apollo/client";

import { forgetHistoryOf } from "@/apollo";
import { addHistoryLine } from "@/features/records";

/**
 * Drops My tasks, this task and its cached history after a refused change, such as one someone else
 * made first, so open lists and panels load them again as they now stand.
 */
export function forgetStaleTask(cache: ApolloCache, taskId: string): void {
  forgetStaleTasks(cache, [taskId]);
}

/** Reloads these tasks and their histories, and My tasks. */
export function forgetStaleTasks(cache: ApolloCache, taskIds: readonly string[]): void {
  if (taskIds.length === 0) return;
  cache.evict({ id: "ROOT_QUERY", fieldName: "myTasks" });
  for (const id of new Set(taskIds)) {
    forgetHistoryOf(cache, { type: "task", id });
    // The panel's query may name the task in another spelling, such as an uppercase link.
    const key = cache.identify({ __typename: "Task", id });
    if (key) cache.evict({ id: key });
  }
  cache.gc();
}

/** Adds the line a change just wrote to its task's cached history. */
export function addTaskHistoryLine(
  cache: ApolloCache,
  payload:
    | {
        task?: { id: string } | null;
        historyLine?: Parameters<typeof addHistoryLine>[1]["line"] | null;
      }
    | undefined,
): void {
  if (payload?.task && payload.historyLine) {
    addHistoryLine(cache, {
      recordType: "TASK",
      recordId: payload.task.id,
      line: payload.historyLine,
    });
  }
}
