import type { Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { TaskChange } from "./taskService";

/** What the assignee gives with Mark done. */
export interface MarkDoneInput {
  /** Required by a task with a form, refused by one without. */
  result?: TaskDecisionResultInput | null;
  /** Required when a connected agent calls: the token of the card the person pressed. */
  decisionToken?: string | null;
  /** Decides for the task's assignee; requires APPROVE_FOR_OTHERS and a comment. */
  forAssignee?: boolean;
  /** The surface that decided, for the decision's log line. */
  path?: TaskDecisionPath;
}

/** One item's answer in a decision. */
export interface TaskItemDecisionInput {
  position: number;
  code: string;
  comment?: string | null;
}

/** The result a task decision gives: one choice, or every item's answer. */
export interface TaskDecisionResultInput {
  code?: string | null;
  comment?: string | null;
  items?: readonly TaskItemDecisionInput[] | null;
}

/** Which surface a decision came from. */
export type TaskDecisionPath = "task_page" | "dialog" | "card" | "bulk";

/** The identifiers and counts an approval decision logs after commit. */
export interface ApprovalDecisionLog {
  taskId: string;
  runId: string;
  outcomeCode: string;
  approvedCount: number;
  rejectedCount: number;
  deciderEmployeeId: string;
  assigneeEmployeeId: string;
  forAssignee: boolean;
  path: TaskDecisionPath;
}

/** An approval decision's result: the changed task and the line to log after commit. */
export interface ApprovalDecisionOutcome {
  change: TaskChange;
  log: ApprovalDecisionLog;
}

/** Trusted, for tasks: decides a built-in approval task, or null when the task is not one. */
export type DecideApprovalTask = (
  ctx: SecurityContext,
  tx: Tx,
  input: { taskId: string } & MarkDoneInput,
) => Promise<ApprovalDecisionOutcome | null>;
