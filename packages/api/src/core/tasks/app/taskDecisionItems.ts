import type { RecordType } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import type { Task as TaskFields, TaskResultOption } from "@getbroccoli/sdk/tasks";

/** One item of an approval task as its reader may see it, with its result once decided. */
export interface TaskDecisionItemRow {
  position: number;
  readable: boolean;
  /** Null when the item has no visible title. */
  title: string | null;
  /** The record it decides and Markdown describing it; null when the reader cannot open it. */
  recordType: RecordType | null;
  recordId: string | null;
  descriptionMarkdown: string | null;
  /** A link opening the item's page; null when the reader cannot open it or no page opens it. */
  openPage: { label: string; path: string } | null;
  code: string | null;
  comment: string | null;
  /** Short notes for the approver. Empty when there are none. */
  notes: string[];
}

/** A task's item rows and whether rejecting an item needs its reason. */
export interface TaskDecisionItems {
  items: TaskDecisionItemRow[];
  requireRejectReason: boolean;
  /** Approved items in the decision, including rows the reader cannot open. */
  approvedCount: number;
  /** Items in the full decision, including rows the reader cannot open. */
  totalCount: number;
}

/**
 * What a read of item rows returns: every row the reader may see, only the visible titles of
 * rejected rows for email, or no row, for the stored policy and counts alone.
 */
export type TaskDecisionItemsRead = "EVERY_ROW" | "REJECTED_TITLES_FOR_EMAIL" | "POLICY_ONLY";

/** Reads the item rows of these tasks as `ctx` may see them, by task id. */
export type ReadTaskDecisionItems = (
  ctx: SecurityContext,
  taskIds: readonly string[],
  read?: TaskDecisionItemsRead,
) => Promise<Map<string, TaskDecisionItems>>;

/** A task's result form and the task id used to load its item rows. */
export interface TaskResultFormView {
  kind: "choice" | "items";
  display: "buttons" | "choices" | null;
  options: TaskResultOption[];
  taskId: string;
}

/** Bulk approval input: open approval tasks, one required comment when deciding for others. */
export interface ApproveTasksInput {
  ids: readonly string[];
  comment?: string | null;
  forAssignee?: boolean;
}

/** What bulk approval decided and what failed per request. */
export interface ApproveTasksResult {
  decided: TaskFields[];
  decidedIds: string[];
  failed: { taskId: string; message: string }[];
}
