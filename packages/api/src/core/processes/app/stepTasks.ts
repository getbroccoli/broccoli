import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import type { Tx } from "@getbroccoli/sdk/db";

import type { NewTask, TaskService } from "../../tasks";
import {
  addDayOffset,
  type IsWorkingDay,
  type ProcessRunFields,
  type RunStep,
  type StepStart,
} from "../domain";
import type { WorkingCalendarsPort } from "../ports";
import { resultFormOf } from "./approvalStepAssignment";
import type { FirstStepsInput } from "./stepStarter";
import { askerOf, filled } from "./stepTaskText";

/** A process's own task type: a step's to-do, whose done step processes follows. */
export const PROCESS_STEP_TO_DO = "process_step_to_do";

/** The steps starting together in one run, with what their tasks need. */
export interface StepsPlan extends FirstStepsInput {
  run: ProcessRunFields;
  starts: StepStart[];
}

/** Each plan's step tasks, created as Broccoli; their ids come back in the order of `plans`. */
export async function createStepTasks(
  { tasks, workingCalendars }: { tasks: TaskService; workingCalendars: WorkingCalendarsPort },
  tx: Tx,
  plans: readonly StepsPlan[],
): Promise<string[]> {
  const workingDays = await workingCalendars.readWorkingDays(tx, {
    employeeIds: subjectsCountingBusinessDays(plans),
    days: plans.map(({ startDay }) => startDay),
  });
  const created = await tasks.createTasks(
    PrincipalSecurityContext.system(),
    tx,
    plans.flatMap((plan) => newTasksOf(plan, workingDays.get(plan.subject?.id ?? "") ?? null)),
  );
  return created.map(({ id }) => id);
}

/**
 * Each plan's progress rows, the steps it started given the tasks created for them: `taskIds`
 * follows the plans' assigned starts, in order.
 */
export function withTaskIds(
  plans: readonly StepsPlan[],
  progress: readonly (readonly RunStep[])[],
  taskIds: readonly string[],
): RunStep[][] {
  let next = 0;
  return plans.map(({ starts }, index) => {
    const taskIdOf = new Map(
      starts.flatMap(({ step, assignee }) => (assignee ? [[step.key, taskIds[next++]!]] : [])),
    );
    return progress[index]!.map((row) => ({
      ...row,
      taskId: taskIdOf.get(row.stepKey) ?? row.taskId,
    }));
  });
}

/** A step row waiting for its turn to start. */
export function waitingRow(stepKey: string): RunStep {
  return {
    runId: "",
    stepKey,
    status: "step_waiting_to_start",
    taskId: null,
    assigneeNote: null,
    skipReason: null,
    finishedAt: null,
    result: null,
  };
}

function subjectsCountingBusinessDays(plans: readonly StepsPlan[]): string[] {
  const ids = plans.flatMap(({ starts, subject }) =>
    subject && starts.some(({ step }) => step.task.due.unit === "business_days")
      ? [subject.id]
      : [],
  );
  return [...new Set(ids)];
}

function newTasksOf(
  { run, processKey, builtIn, subject, startDay, starts }: StepsPlan,
  isWorkingDay: IsWorkingDay | null,
): NewTask[] {
  return starts.flatMap(({ step, assignee }) =>
    assignee
      ? [
          {
            type: PROCESS_STEP_TO_DO,
            sourceKey: processKey,
            title: filled(step.task.title, subject, run.triggerEvent),
            description:
              step.task.description === null
                ? null
                : filled(step.task.description, subject, run.triggerEvent),
            assigneeEmployeeId: assignee.employeeId,
            askedByEmployeeId: askerOf(step.task.askedBy, run.triggerEvent),
            subjectEmployeeId: subject?.id ?? null,
            record: { recordType: run.recordType, recordId: run.recordId },
            dueDate: addDayOffset(startDay, step.task.due, isWorkingDay),
            resultForm: resultFormOf({ run, processKey, builtIn, step }),
            cause: { kind: "PROCESS_RUN", ref: run.id },
          },
        ]
      : [],
  );
}
