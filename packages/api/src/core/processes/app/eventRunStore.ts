import { dateInLondon } from "@broccoli/sdk/dates";
import type { Tx } from "@broccoli/sdk/db";
import type { Employees } from "@broccoli/sdk/employees";
import type { RecordTypeRegistry } from "@broccoli/sdk/records";
import { PrincipalSecurityContext } from "@broccoli/sdk/security";

import type { TaskService } from "../../tasks";
import { manualRunRepository, pageTaskVisitRepository, processRepository } from "../db";
import type { CheckedManualProcess, CheckedPageStep, TriggerEvent } from "../domain";
import type { PeoplePort } from "../ports";
import { createPageTask, pageAssignee, type PageTaskRun } from "./pageTasks";
import { retainDefinition, subjectOf } from "./storedRuns";

/** Stores the runs events start, whose pages go to people as tasks. */
export interface EventRunStore {
  /**
   * Trusted, in the event's transaction: starts a run of the event process about the record, its
   * first page a task for its assignee; or, with a run in progress, gives its open page to whoever
   * the step's rule names now, cancelling the task of the one it named before, and the run when it
   * names nobody. Returns what it did.
   */
  startEventRun(
    tx: Tx,
    process: CheckedManualProcess,
    start: EventRunStart,
  ): Promise<EventRunOutcome>;
  /** Whether any of these tasks still gives its assignee an open page visit. */
  holdsOpenPage(tx: Tx, taskIds: readonly string[]): Promise<boolean>;
}

/** A run an event starts about one of its records, with the event as that record's run keeps it. */
export interface EventRunStart {
  id: string;
  recordType: string;
  recordId: string;
  triggerEvent: TriggerEvent;
  startKey: string;
}

export type EventRunOutcome =
  | { outcome: "run_started"; runId: string; taskId: string }
  | { outcome: "no_assignee" }
  | { outcome: "assignee_kept"; runId: string }
  | { outcome: "assignee_changed"; runId: string; taskId: string }
  | { outcome: "run_cancelled"; runId: string };

export interface EventRunStoreDependencies {
  employees: Employees;
  tasks: TaskService;
  people: PeoplePort;
  recordTypes: () => RecordTypeRegistry;
  now: () => Date;
}

export function createEventRunStore(dependencies: EventRunStoreDependencies): EventRunStore {
  return {
    startEventRun: (tx, process, start) => startEventRunIn(dependencies, tx, process, start),
    holdsOpenPage: (tx, taskIds) => pageTaskVisitRepository(tx).holdsOpenPage(taskIds),
  };
}

/** Why an event process's run was cancelled, as its readers see it. */
const ASSIGNEE_REMOVED_REASON = "Nobody can take the step any more.";

/** Why a page's task was cancelled when its step went to someone else. */
const REASSIGNED_REASON = "The step went to someone else.";

async function startEventRunIn(
  dependencies: EventRunStoreDependencies,
  tx: Tx,
  process: CheckedManualProcess,
  start: EventRunStart,
): Promise<EventRunOutcome> {
  const { tasks } = dependencies;
  const runs = manualRunRepository(tx);
  const visits = pageTaskVisitRepository(tx);
  // The process, then employments, its task and the run, in the order a reset and a task's answer
  // take them, so neither answers nor other events change the run until this one commits; a
  // reused definition comes without the lock.
  const definition = await retainDefinition(tx, process);
  await processRepository(tx).lockProcess(definition.processId);
  await dependencies.employees.trusted(tx).holdWrites();
  const current = await visits.findRunInProgress(
    definition.processId,
    start.recordType,
    start.recordId,
  );
  if (!current) return insertEventRun(dependencies, tx, process, definition, start);
  if (current.taskId) await tasks.lockInTransaction(tx, [current.taskId]);
  const locked = await runs.lockRun(current.id);
  if (!locked || !current.taskId) return { outcome: "assignee_kept", runId: current.id };
  // The employee the record is about may have changed with the event, as a job's driver does.
  const subject = await subjectOf(dependencies, tx, locked);
  if (subject.subjectEmployeeId !== locked.subjectEmployeeId) {
    await runs.setSubject(current.id, subject);
  }
  return reassignOpenPage(
    dependencies,
    tx,
    process,
    { id: current.id, ...locked, ...subject },
    { ...current, taskId: current.taskId },
  );
}

/** Starts the run about the record, its first page a task for its assignee; none for nobody. */
async function insertEventRun(
  dependencies: EventRunStoreDependencies,
  tx: Tx,
  process: CheckedManualProcess,
  definition: { processId: string; versionId: string },
  start: EventRunStart,
): Promise<EventRunOutcome> {
  const { now } = dependencies;
  const runs = manualRunRepository(tx);
  const step = process.steps[0] as CheckedPageStep;
  const subject = await subjectOf(dependencies, tx, start);
  const run = { id: start.id, ...subject };
  const assigneeEmployeeId = await pageAssignee(dependencies, tx, step.assignee!, run);
  if (!assigneeEmployeeId) return { outcome: "no_assignee" };
  await runs.insertRun({
    ...run,
    processId: definition.processId,
    processVersionId: definition.versionId,
    startDay: dateInLondon(now()),
    triggerEvent: start.triggerEvent,
    startKey: start.startKey,
  });
  const processKey = `${process.moduleId}/${process.key}`;
  const taskId = await createPageTask(dependencies, tx, {
    run,
    processKey,
    step,
    assigneeEmployeeId,
  });
  await runs.insertVisits(start.id, [
    { visit: 1, stepKey: step.key, result: null, values: {}, visitedAt: now(), taskId },
  ]);
  return { outcome: "run_started", runId: start.id, taskId };
}

/** Gives the run's open page to whoever its step's rule names now; cancels the run when nobody. */
async function reassignOpenPage(
  dependencies: EventRunStoreDependencies,
  tx: Tx,
  process: CheckedManualProcess,
  run: PageTaskRun,
  open: { visit: number; stepKey: string; taskId: string },
): Promise<EventRunOutcome> {
  const { tasks, now } = dependencies;
  const step = process.steps.find(({ key }) => key === open.stepKey) as CheckedPageStep | undefined;
  // A step the build no longer gives anyone keeps its task, as the run's definition does.
  if (!step?.assignee) return { outcome: "assignee_kept", runId: run.id };
  const assigneeEmployeeId = await pageAssignee(dependencies, tx, step.assignee, run);
  const [task] = await tasks.readTasksInTransaction(tx, [open.taskId]);
  if (assigneeEmployeeId === task?.assigneeEmployeeId) {
    return { outcome: "assignee_kept", runId: run.id };
  }
  const system = PrincipalSecurityContext.system();
  const cause = { kind: "PROCESS_RUN" as const, ref: run.id };
  const runs = manualRunRepository(tx);
  if (!assigneeEmployeeId) {
    await tasks.cancelInTransaction(system, tx, {
      taskIds: [open.taskId],
      reason: ASSIGNEE_REMOVED_REASON,
      cause,
    });
    await runs.cancelRun(
      run.id,
      now(),
      "cancelled_because_step_assignee_was_removed",
      ASSIGNEE_REMOVED_REASON,
    );
    return { outcome: "run_cancelled", runId: run.id };
  }
  await tasks.cancelInTransaction(system, tx, {
    taskIds: [open.taskId],
    reason: REASSIGNED_REASON,
    cause,
  });
  const processKey = `${process.moduleId}/${process.key}`;
  const taskId = await createPageTask(dependencies, tx, {
    run,
    processKey,
    step,
    assigneeEmployeeId,
  });
  await pageTaskVisitRepository(tx).setVisitTask(run.id, open.visit, taskId);
  return { outcome: "assignee_changed", runId: run.id, taskId };
}
