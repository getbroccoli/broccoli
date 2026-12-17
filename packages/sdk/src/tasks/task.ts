import type { CalendarDate } from "../dates";

export const TASK_STATUSES = ["to_do", "done", "cancelled"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/** The record a task acts on, as the records registry names it. */
export interface TaskRecord {
  recordType: string;
  recordId: string;
}

/** A task's facts, as stored. */
export interface Task {
  id: string;
  /** `manual_to_do`, or the type of the feature that created it. */
  type: string;
  status: TaskStatus;
  title: string;
  description: string | null;
  assigneeEmployeeId: string;
  askedByEmployeeId: string | null;
  subjectEmployeeId: string | null;
  record: TaskRecord | null;
  dueDate: CalendarDate | null;
  doneAt: Date | null;
  doneByEmployeeId: string | null;
  cancelledAt: Date | null;
  cancelReason: string | null;
  /** What it asks its assignee to give when they mark it done; null for a plain to-do. */
  resultForm: TaskResultForm | null;
  /** What its assignee gave, once done. */
  result: TaskResult | null;
  createdAt: Date;
  updatedAt: Date;
}

/** What a task asks its assignee to give when they mark it done; processes copy it from a step. */
export type TaskResultForm = ChoiceTaskResultForm | ItemsTaskResultForm;

/** A choice between options a process declared. */
export interface ChoiceTaskResultForm {
  kind: "choice";
  /** `buttons` in the task's header, at most three; `choices` as a list in its body. */
  display: "buttons" | "choices";
  options: TaskResultOption[];
}

/** A form whose rows are the request's items, each approved or rejected on its own. */
export interface ItemsTaskResultForm {
  kind: "items";
}

/** One answer a form offers; features match its `code`, never its label. */
export interface TaskResultOption {
  code: string;
  label: string;
  commentRequired: boolean;
}

/** What the assignee gave: an option's code, and their comment. */
export interface TaskResult {
  code: string;
  comment: string | null;
}

/** One item's answer in an item decision. */
export type TaskItemDecisionCode = "approved" | "rejected";

/** One item's stored answer. */
export interface TaskItemResult {
  position: number;
  code: TaskItemDecisionCode;
  comment: string | null;
}

/** The longest comment a result or an item reason keeps. */
export const MAX_RESULT_COMMENT_LENGTH = 2000;
