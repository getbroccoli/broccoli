import { ApplicationError } from "@getbroccoli/sdk";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { TaskResult } from "@getbroccoli/sdk/tasks";

import type { AssigneeNote } from "./assigneeRule";
import type { TriggerEvent } from "./eventTrigger";

export const RUN_STATUSES = ["in_progress", "finished", "cancelled"] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export const START_CAUSES = [
  "started_on_record_date",
  "started_by_admin",
  "started_on_event",
  "started_by_person",
  "started_by_public_visitor",
  "started_from_form",
] as const;
export type StartCause = (typeof START_CAUSES)[number];

/** How a manual process's runs start: by a signed-in person, or a visitor at its public link. */
export const MANUAL_START_CAUSES = [
  "started_by_person",
  "started_by_public_visitor",
] as const satisfies readonly StartCause[];

export const CANCEL_CAUSES = [
  "cancelled_because_step_assignee_was_removed",
  "cancelled_because_subject_was_removed",
  "cancelled_because_record_was_withdrawn",
  "cancelled_because_request_was_replaced",
  "cancelled_because_person_left",
  "cancelled_because_process_changed",
] as const;
export type CancelCause = (typeof CANCEL_CAUSES)[number];

export const STEP_STATUSES = [
  "step_waiting_to_start",
  "step_awaiting_task_completion",
  "step_completed",
  "step_skipped",
  "step_not_reached",
  "step_cancelled",
] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];

export const SKIP_REASONS = [
  "no_assignee_for_step",
  "condition_not_met",
  "approval_already_decided",
] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];

/** Why a run whose subject was removed stops, on the run for admins. */
export const SUBJECT_REMOVED = "The person this process is about was removed from Broccoli.";

/** What the tasks of a run cancelled for a removal tell their assignees; the detail stays on the run. */
export const PROCESS_CANCELLED = "This process was cancelled.";

/** One run of a process version for one record, as stored. */
export interface ProcessRunFields {
  id: string;
  processId: string;
  processVersionId: string;
  recordType: string;
  recordId: string;
  /** The employee the run is about, which permission scopes filter on; null for a record about nobody. */
  subjectEmployeeId: string | null;
  startCause: StartCause;
  startedByEmployeeId: string | null;
  /** The date the trigger fired for; with the process, `startKey` keeps it from starting twice. */
  triggerDate: CalendarDate | null;
  startKey: string | null;
  /** The event that started the run, for `started_on_event`; steps read who acted from it. */
  triggerEvent: TriggerEvent | null;
  /** The day due dates count from. */
  startDay: CalendarDate;
  status: RunStatus;
  finishedAt: Date | null;
  cancelledAt: Date | null;
  cancelledByEmployeeId: string | null;
  cancelCause: CancelCause | null;
  cancelReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Where one step of a run stands; its task, created when the step starts, is the work. */
export interface RunStep {
  runId: string;
  stepKey: string;
  status: StepStatus;
  /** Null for a step waiting, skipped or not reached, and once the task's assignee was removed. */
  taskId: string | null;
  assigneeNote: AssigneeNote | null;
  skipReason: SkipReason | null;
  finishedAt: Date | null;
  /** What the task's assignee gave, kept on the step as the task goes with its assignee. */
  result: TaskResult | null;
}

/** Whether a run with these steps has nothing left to do: every step completed, skipped or not reached. */
export function isEveryStepDone(steps: readonly Pick<RunStep, "status">[]): boolean {
  return steps.every(({ status }) => FINISHED_STATUSES.has(status));
}

/**
 * A run with its steps, and the rules of its life: its steps start once the steps they wait for are
 * done, complete as their tasks are done, the run finishes when none awaits a task or waits, and it
 * is cancelled when it can no longer run. Every change returns a new run; the original stays.
 */
export class ProcessRun implements Readonly<ProcessRunFields> {
  declare readonly id: string;
  declare readonly processId: string;
  declare readonly processVersionId: string;
  declare readonly recordType: string;
  declare readonly recordId: string;
  declare readonly subjectEmployeeId: string | null;
  declare readonly startCause: StartCause;
  declare readonly startedByEmployeeId: string | null;
  declare readonly triggerDate: CalendarDate | null;
  declare readonly startKey: string | null;
  declare readonly triggerEvent: TriggerEvent | null;
  declare readonly startDay: CalendarDate;
  declare readonly status: RunStatus;
  declare readonly finishedAt: Date | null;
  declare readonly cancelledAt: Date | null;
  declare readonly cancelledByEmployeeId: string | null;
  declare readonly cancelCause: CancelCause | null;
  declare readonly cancelReason: string | null;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;

  readonly steps: readonly RunStep[];

  private constructor(fields: ProcessRunFields, steps: readonly RunStep[]) {
    Object.assign(this, fields);
    this.steps = steps;
  }

  /** The run and its steps, as stored. */
  static restore(fields: ProcessRunFields, steps: readonly RunStep[]): ProcessRun {
    return new ProcessRun(fields, steps);
  }

  /** The tasks of steps still awaiting them. */
  openTaskIds(): string[] {
    return openTaskIdsOf(this.steps);
  }

  /**
   * Completes the steps awaiting these done tasks with their results, and finishes the run once no
   * step awaits a task; a run that cannot go on stays in progress, for the daily check to cancel.
   * `settle` is what the process then does with the steps, such as repeating one.
   */
  completeTasks(
    resultsByTaskId: ReadonlyMap<string, TaskResult | null>,
    now: Date,
    canGoOn: boolean,
    settle: (steps: readonly RunStep[]) => readonly RunStep[] = (steps) => steps,
  ): ProcessRun {
    if (this.status === "cancelled") {
      throw new ApplicationError("CONFLICT", PROCESS_CANCELLED);
    }
    const steps = this.steps.map((step) =>
      step.status === "step_awaiting_task_completion" &&
      step.taskId &&
      resultsByTaskId.has(step.taskId)
        ? {
            ...step,
            status: "step_completed" as const,
            finishedAt: now,
            result: resultsByTaskId.get(step.taskId) ?? null,
          }
        : step,
    );
    if (!canGoOn || this.status === "finished") return this.with({}, steps);
    return this.settled(settle(steps), now);
  }

  /**
   * The run with these waiting steps started or not reached, as stored; it finishes when none
   * awaits a task or waits.
   */
  withDecidedSteps(decided: readonly RunStep[], now: Date): ProcessRun {
    const byKey = new Map(decided.map((step) => [step.stepKey, step]));
    return this.settled(
      this.steps.map((step) => byKey.get(step.stepKey) ?? step),
      now,
    );
  }

  /**
   * Why a run in progress can no longer run, if it cannot: its subject is gone, or a step still
   * awaiting its task lost it with its assignee. A step done before its assignee left changes nothing.
   */
  removal(subjectExists: boolean): { cause: CancelCause; stepKey: string | null } | null {
    if (this.status !== "in_progress") return null;
    if (!subjectExists) return { cause: "cancelled_because_subject_was_removed", stepKey: null };
    const orphan = this.steps.find(
      ({ status, taskId }) => status === "step_awaiting_task_completion" && taskId === null,
    );
    return orphan
      ? { cause: "cancelled_because_step_assignee_was_removed", stepKey: orphan.stepKey }
      : null;
  }

  /** Cancels a run in progress: its awaiting steps are cancelled, done steps stay. */
  cancel(cancellation: {
    cause: CancelCause;
    reason: string;
    byEmployeeId: string | null;
    now: Date;
  }): ProcessRun {
    if (this.status !== "in_progress") {
      throw new ApplicationError("CONFLICT", "Only a run in progress can be cancelled.");
    }
    return this.with(
      {
        status: "cancelled",
        cancelledAt: cancellation.now,
        cancelledByEmployeeId: cancellation.byEmployeeId,
        cancelCause: cancellation.cause,
        cancelReason: cancellation.reason,
      },
      this.steps.map((step) =>
        step.status === "step_awaiting_task_completion" || step.status === "step_waiting_to_start"
          ? { ...step, status: "step_cancelled", finishedAt: cancellation.now }
          : step,
      ),
    );
  }

  private settled(steps: readonly RunStep[], now: Date): ProcessRun {
    return isEveryStepDone(steps)
      ? this.with({ status: "finished", finishedAt: now }, steps)
      : this.with({}, steps);
  }

  private with(changes: Partial<ProcessRunFields>, steps: readonly RunStep[]): ProcessRun {
    return new ProcessRun({ ...this, ...changes }, steps);
  }
}

/** The tasks of these steps still awaiting them. */
export function openTaskIdsOf(steps: readonly RunStep[]): string[] {
  return steps.flatMap(({ status, taskId }) =>
    status === "step_awaiting_task_completion" && taskId ? [taskId] : [],
  );
}

const FINISHED_STATUSES: ReadonlySet<StepStatus> = new Set([
  "step_completed",
  "step_skipped",
  "step_not_reached",
]);
