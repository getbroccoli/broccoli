import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { TaskResult, TaskStatus } from "@getbroccoli/sdk/tasks";

import type { ProcessRunFields as StoredRun, RunStatus, RunStep } from "../domain";
import type { TaskApprovalSubjectKey } from "../ports";

// The shapes the process service returns.

/** A process as admins see it. */
export interface Process {
  id: string;
  key: string;
  name: string;
  description: string;
  isOn: boolean;
  turnedOnAt: Date | null;
  activeVersion: { id: string; version: number };
}

/** A run with the name of its process. */
export type ProcessRun = Omit<
  StoredRun,
  | "processId"
  | "processVersionId"
  | "triggerDate"
  | "startKey"
  | "recordType"
  | "recordId"
  | "updatedAt"
> & {
  processKey: string;
  processName: string;
  record: { recordType: string; recordId: string };
};

/** One step of a run, with its task once it has one. */
export interface ProcessRunStep {
  key: string;
  /** As its task got it. */
  title: string;
  status: RunStep["status"];
  assigneeNote: RunStep["assigneeNote"];
  skipReason: RunStep["skipReason"];
  finishedAt: Date | null;
  result: ProcessRunStepResult | null;
  task: ProcessRunTask | null;
}

/** What a step's task was given, with the words of the button pressed. */
export type ProcessRunStepResult = TaskResult & { label: string };

export interface ProcessRunTask {
  id: string;
  assigneeEmployeeId: string;
  dueDate: CalendarDate | null;
  status: TaskStatus;
}

/** A run and its steps, in the order its version lists them. */
export interface ProcessRunDetails {
  run: ProcessRun;
  steps: ProcessRunStep[];
}

/** How far a run is, as one of its tasks' readers may see it: never the other steps. */
export interface StepProgress {
  processName: string;
  subjectEmployeeId: string | null;
  status: RunStatus;
  /** When it finished or was cancelled. */
  endedAt: Date | null;
  doneSteps: number;
  totalSteps: number;
  /** Whether this task's step gives the run its outcome. */
  decidesOutcome: boolean;
  /** On the outcome step's own task once given; null otherwise. */
  outcome: RunOutcome | null;
  /** The record a built-in approval's decide step decides; absent on every other task. */
  approval?: TaskApprovalSubjectKey;
}

/** A run as a record's history cause reads: its process's name, and its outcome once it gave one. */
export interface RunCause {
  processName: string;
  outcome: RunOutcome | null;
}

/** A task's approval subject key and the task id used to load its item rows. */
export type TaskApprovalView = {
  subject: TaskApprovalSubjectKey;
  taskId: string;
  /** Whether the task decides each item, so its approval has item rows to read. */
  decidesItems: boolean;
};

/** A run's outcome as its outcome step's readers see it: the result, labelled as an outcome. */
export interface RunOutcome {
  code: string;
  label: string;
  comment: string | null;
  /** Who gave it; null once they are removed. */
  byEmployeeId: string | null;
  /**
   * When it was given: the moment of the change it caused for a record's history, whose line
   * shares that moment, else when its step finished.
   */
  at: Date;
}
