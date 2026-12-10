import { dateInLondon } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import type { TaskService } from "../../tasks";
import {
  manualRunRepository,
  type OpenRun,
  pageTaskVisitRepository,
  processRepository,
} from "../db";
import {
  actionsAfter,
  type CheckedManualProcess,
  type CheckedPageStep,
  type RegisteredActions,
  type TriggerEvent,
} from "../domain";
import type { PeoplePort } from "../ports";
import { createPageTask, pageAssignee, type PageTaskRun } from "./pageTasks";
import { createScreenRunActions } from "./screenRunActions";
import { holdEventProcesses, retainDefinition, subjectOf } from "./storedRuns";

/** Stores the runs events start, whose pages go to people as tasks. */
export interface EventRunStore {
  /**
   * Trusted, in the events' transaction, for each start in order: starts a run of the event process
   * about the record, which runs the actions it opens on as Broccoli, then gives its first page to
   * its assignee as a task, or finishes without one; or, with a run in progress, gives its
   * open page to whoever the step's rule names now, cancelling the task of the one it named before,
   * and the run when it names nobody; a run of an older version is replaced. Returns what each did.
   */
  startEventRuns(
    tx: Tx,
    process: CheckedManualProcess,
    starts: readonly EventRunStart[],
  ): Promise<EventRunOutcome[]>;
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
  | { outcome: "run_finished"; runId: string }
  | { outcome: "no_assignee" }
  | { outcome: "assignee_kept"; runId: string }
  | { outcome: "assignee_changed"; runId: string; taskId: string }
  | { outcome: "run_cancelled"; runId: string }
  | { outcome: "run_replaced"; replacedRunId: string; runId: string | null; taskId: string | null };

export interface EventRunStoreDependencies {
  /** The build's module processes, whose event-started ones an opening action's events may move. */
  processes: readonly CheckedManualProcess[];
  actions: RegisteredActions;
  employees: Employees;
  tasks: TaskService;
  people: PeoplePort;
  recordTypes: () => RecordTypeRegistry;
  now: () => Date;
}

export function createEventRunStore(dependencies: EventRunStoreDependencies): EventRunStore {
  return {
    startEventRuns: (tx, process, starts) => startEventRunsIn(dependencies, tx, process, starts),
    holdsOpenPage: (tx, taskIds) => pageTaskVisitRepository(tx).holdsOpenPage(taskIds),
  };
}

/** Why an event process's run was cancelled, as its readers see it. */
const ASSIGNEE_REMOVED_REASON = "Nobody can take the step any more.";

/** Why a run, and its page's task, were cancelled when the build declared its process otherwise. */
const PROCESS_CHANGED_REASON = "The process changed.";

/** Why a page's task was cancelled when its step went to someone else. */
const REASSIGNED_REASON = "The step went to someone else.";

async function startEventRunsIn(
  dependencies: EventRunStoreDependencies,
  tx: Tx,
  process: CheckedManualProcess,
  starts: readonly EventRunStart[],
): Promise<EventRunOutcome[]> {
  if (starts.length === 0) return [];
  const { actions, page } = openingOf(process);
  // Every event process first when actions open the run, as an answer whose actions run takes them;
  // then the process, then employments, its tasks and runs, in the order a reset and a task's answer
  // take them, so neither answers nor other events change the runs until these commit; a
  // reused definition comes without the lock.
  if (actions.length > 0) await holdEventProcesses(dependencies.processes, tx);
  const definition = await retainDefinition(tx, process);
  await processRepository(tx).lockProcess(definition.processId);
  await dependencies.employees.trusted(tx).holdWrites();
  // A process's runs are about its subject's record type, which every start names.
  const open = await pageTaskVisitRepository(tx).findRunsInProgress(
    definition.processId,
    starts[0]!.recordType,
    starts.map(({ recordId }) => recordId),
  );
  const firstPage = page && { visit: actions.length + 1, stepKey: page.key };
  const outcomes: EventRunOutcome[] = [];
  for (const start of starts) {
    const current = open.get(start.recordId) ?? null;
    const outcome = await startEventRunIn(dependencies, tx, process, definition, start, current);
    outcomes.push(outcome);
    // A later event about the same record finds the run as this one left it.
    const left = openAfter(outcome, current, firstPage);
    if (left) open.set(start.recordId, left);
    else open.delete(start.recordId);
  }
  return outcomes;
}

/**
 * The record's run in progress and its open visit after an event's outcome, a started run's being
 * its first page; null for none.
 */
function openAfter(
  outcome: EventRunOutcome,
  current: OpenRun | null,
  firstPage: { visit: number; stepKey: string } | null,
): OpenRun | null {
  switch (outcome.outcome) {
    case "assignee_kept":
      return current;
    case "assignee_changed":
      return { ...current!, taskId: outcome.taskId };
    case "run_started":
      return { id: outcome.runId, ...firstPage!, taskId: outcome.taskId };
    case "run_replaced":
      return outcome.taskId ? { id: outcome.runId!, ...firstPage!, taskId: outcome.taskId } : null;
    case "run_finished":
    case "no_assignee":
    case "run_cancelled":
      return null;
  }
}

/** The action steps an event's run opens on, in order, and the page step after them; null for none. */
function openingOf(process: CheckedManualProcess) {
  const steps = new Map(process.steps.map((step) => [step.key, step]));
  const { steps: actions, next: page } = actionsAfter(steps, process.steps[0]!.key);
  return { actions, page };
}

async function startEventRunIn(
  dependencies: EventRunStoreDependencies,
  tx: Tx,
  process: CheckedManualProcess,
  definition: { processId: string; versionId: string },
  start: EventRunStart,
  current: OpenRun | null,
): Promise<EventRunOutcome> {
  const { tasks } = dependencies;
  const runs = manualRunRepository(tx);
  if (!current) return insertEventRun(dependencies, tx, process, definition, start);
  if (current.taskId) await tasks.lockInTransaction(tx, [current.taskId]);
  const locked = await runs.lockRun(current.id);
  if (locked && locked.processVersionId !== definition.versionId) {
    return replaceRun(dependencies, tx, process, definition, start, current);
  }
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

/**
 * Cancels a run of an older version, whose pages and answers no longer fit the build, with its
 * task, and starts one of the current version about the record instead.
 */
async function replaceRun(
  dependencies: EventRunStoreDependencies,
  tx: Tx,
  process: CheckedManualProcess,
  definition: { processId: string; versionId: string },
  start: EventRunStart,
  current: { id: string; taskId: string | null },
): Promise<EventRunOutcome> {
  const cause = { kind: "PROCESS_RUN" as const, ref: current.id };
  const reason = PROCESS_CHANGED_REASON;
  const system = PrincipalSecurityContext.system();
  const taskIds = current.taskId ? [current.taskId] : [];
  await dependencies.tasks.cancelInTransaction(system, tx, { taskIds, reason, cause });
  await manualRunRepository(tx).cancelRun(
    current.id,
    dependencies.now(),
    "cancelled_because_process_changed",
    reason,
  );
  const started = await insertEventRun(dependencies, tx, process, definition, start);
  const runId = started.outcome === "no_assignee" ? null : started.runId;
  const taskId = started.outcome === "run_started" ? started.taskId : null;
  return { outcome: "run_replaced", replacedRunId: current.id, runId, taskId };
}

/**
 * Starts the run about the record: runs the actions it opens on as Broccoli, then gives its first
 * page to the page's assignee as a task, or finishes without a page. None when the page's rule,
 * read before the actions run, names nobody.
 */
async function insertEventRun(
  dependencies: EventRunStoreDependencies,
  tx: Tx,
  process: CheckedManualProcess,
  definition: { processId: string; versionId: string },
  start: EventRunStart,
): Promise<EventRunOutcome> {
  const { now } = dependencies;
  const runs = manualRunRepository(tx);
  const { actions, page } = openingOf(process);
  const subject = await subjectOf(dependencies, tx, start);
  const run = { id: start.id, ...subject };
  const assigneeEmployeeId = page && (await pageAssignee(dependencies, tx, page.assignee!, run));
  if (page && !assigneeEmployeeId) return { outcome: "no_assignee" };
  await runs.insertRun({
    ...run,
    processId: definition.processId,
    processVersionId: definition.versionId,
    startDay: dateInLondon(now()),
    triggerEvent: start.triggerEvent,
    startKey: start.startKey,
  });
  await createScreenRunActions(dependencies).runActions(
    tx,
    PrincipalSecurityContext.system(),
    {
      screenRunId: start.id,
      subjectId: start.recordId,
      latestValues: {},
      actions: actions.map((step, index) => ({ visit: index + 1, step })),
    },
    { ...run, triggerEvent: start.triggerEvent },
  );
  if (!page) {
    await runs.finishRun(start.id, now());
    return { outcome: "run_finished", runId: start.id };
  }
  const processKey = `${process.moduleId}/${process.key}`;
  const taskId = await createPageTask(dependencies, tx, {
    run,
    processKey,
    step: page,
    assigneeEmployeeId: assigneeEmployeeId!,
  });
  const visit = actions.length + 1;
  await runs.insertVisits(start.id, [
    { visit, stepKey: page.key, result: null, values: {}, visitedAt: now(), taskId },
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
