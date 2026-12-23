import { createContext, use } from "react";

import type { RefetchQuery } from "../data";
import type {
  TaskResultDisplay,
  TaskResultInput,
  TaskResultKind,
  TaskResultOption,
} from "../graphql";

/** One option of a choice form. */
export type TaskDecisionOption = Pick<TaskResultOption, "code" | "label" | "commentRequired">;

/** One item of an items form, as this reader may see it. */
export interface TaskDecisionItem {
  position: number;
  /** Omitted by consumers whose queries predate the explicit access state. */
  readable?: boolean;
  title: string | null;
  openPage: { label: string; path: string } | null;
  /** Short notes under the title. Absent on queries that predate them. */
  notes?: readonly string[];
  /** The record the item decides and its description; null when the reader may not read it. */
  recordType?: string | null;
  recordId?: string | null;
  descriptionMarkdown?: string | null;
}

/** A task's result form, as its decision shows it. */
export interface TaskDecisionForm {
  /** Absent on older module queries, which only ask for a choice form. */
  kind?: TaskResultKind;
  display?: TaskResultDisplay | null;
  options?: TaskDecisionOption[];
  items?: TaskDecisionItem[];
  requireRejectReason?: boolean;
}

/**
 * The app's task actions for one caller, which holds its own run and pending state; `refetch`
 * lists the active queries a done task changes.
 */
export type UseTaskActions = (options: { refetch: RefetchQuery[] }) => {
  isPending: boolean;
  markDone: (
    id: string,
    result: TaskResultInput,
    options?: { forAssignee?: boolean; fromDialog?: boolean },
  ) => Promise<MarkDoneOutcome>;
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
