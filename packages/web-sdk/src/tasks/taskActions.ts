import { createContext, use } from "react";

import type { RefetchQuery } from "../data";
import type { TaskResultDisplay, TaskResultInput, TaskResultOption } from "../graphql";

/** A task's result form, as its decision shows it. */
export interface TaskDecisionForm {
  display: TaskResultDisplay;
  options: Pick<TaskResultOption, "code" | "label" | "commentRequired">[];
}

/**
 * The app's task actions for one caller, which holds its own run and pending state; `refetch`
 * lists the active queries a done task changes.
 */
export type UseTaskActions = (options: { refetch: RefetchQuery[] }) => {
  isPending: boolean;
  markDone: (id: string, result: TaskResultInput) => Promise<MarkDoneOutcome>;
};

/**
 * How marking a task done ended: DONE, REFUSED when the API refused it, such as for a change
 * someone made first, and FAILED when it may not have reached the API.
 */
export type MarkDoneOutcome = "DONE" | "REFUSED" | "FAILED";

/** Provides the app's task actions, so a decision runs the app's one mark-done. */
export const TaskActionsProvider = createContext<UseTaskActions | null>(null);

/** The app's task actions, for this caller. */
export function useAppTaskActions(options: { refetch: RefetchQuery[] }) {
  const useTaskActions = use(TaskActionsProvider);
  if (!useTaskActions) throw new Error("A task decision renders inside the app's task actions");
  return useTaskActions(options);
}

/** The app's query of the viewer's tasks, by operation name, refetched after a change to a task. */
export const MY_TASKS_QUERY = "MyTasks";
