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
export interface TaskResultForm {
  /** Only `choice` now; a `text` kind can come later. */
  kind: "choice";
  /** `buttons` in the task's header, at most three; `choices` as a list in its body. */
  display: "buttons" | "choices";
  options: TaskResultOption[];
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
