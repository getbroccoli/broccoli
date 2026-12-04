import { DrizzleQueryError } from "drizzle-orm";
import { DatabaseError } from "pg";
import { ApplicationError, type Logger } from "@broccoli/sdk";
import { dateInLondon } from "@broccoli/sdk/dates";
import { isUniqueViolation, type Orm, type Transact, type Tx } from "@broccoli/sdk/db";
import type { Employees } from "@broccoli/sdk/employees";
import type {
  ProcessActionRegistration,
  ProcessActionResult,
  ProcessActionRun,
} from "@broccoli/sdk/processes";
import type { RecordType, RecordTypeRegistry } from "@broccoli/sdk/records";
import { PrincipalSecurityContext, type SecurityContext } from "@broccoli/sdk/security";

import { createRecordPortService } from "../../records";
import type { TaskService } from "../../tasks";
import { manualRunRepository, type StoredManualRun } from "../db";
import {
  actionVisitBytesOf,
  type CheckedManualProcess,
  type CheckedActionStep,
  type CheckedPageStep,
  type RegisteredActions,
  type PlannedChange,
  resolvedParam,
  selectedRecordTypeOf,
  type StepValues,
  type TriggerEvent,
} from "../domain";
import type { PeoplePort } from "../ports";
import { createPageTask, pageAssignee, type PageTaskRun } from "./pageTasks";

/**
 * Stores the runs of manual processes: a run with every visit so far at its first change, each
 * later result, and the actions they run as Broccoli, all in one transaction per result.
 */
export interface ScreenRunStore {
  /**
   * Stores the planned change and runs its actions as Broccoli, with the person as history author,
   * in one transaction, first marking done the task it answers; returns the ids of the records
   * actions created, by action visit, and the task the next page went to. That page goes as a task
   * to its step's assignee, or, after a task's answer, to the employee who started the run; else
   * the starter sees it at once. Nothing is stored when an action or a check fails. An action's
   * refusal of the person comes first, before any read or lock. NOT_FOUND for a stored run that
   * ended meanwhile, or a starter whose employee is gone; CONFLICT for a visit or task answered
   * meanwhile, or a next page nobody can take; INVALID_INPUT for a list selection the person cannot
   * read or params the action's schema refuses; an action's own refusal as it gave it.
   */
  storeChange(
    ctx: SecurityContext,
    process: CheckedManualProcess,
    change: PlannedChange,
  ): Promise<StoredChange>;
  /** Cancels these runs as left by their person, if stored and in progress; returns those cancelled. */
  cancelLeftRuns(ids: readonly string[]): Promise<string[]>;
  /** Cancels the stored runs whose latest visit is more than a day old, but those a save holds; returns how many. */
  cancelIdleRuns(): Promise<number>;
  /** The stored run, for whoever started it and those who may read its subject's runs; null otherwise. */
  readRun(ctx: SecurityContext, id: string): Promise<StoredManualRun | null>;
  /** The stored run the user started; null for none. */
  readStartedRun(userId: string, id: string): Promise<StoredManualRun | null>;
  /** Trusted: the stored run whose visit this task gives its assignee; null for none. */
  readRunOfTask(taskId: string): Promise<StoredManualRun | null>;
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

/** What a stored change made: the records its actions created, by visit, and the next page's task. */
export interface StoredChange {
  created: Map<number, string>;
  nextTask: { id: string; assigneeEmployeeId: string } | null;
}

export interface ScreenRunStoreDependencies {
  orm: Orm;
  transact: Transact;
  actions: RegisteredActions;
  employees: Employees;
  tasks: TaskService;
  people: PeoplePort;
  recordTypes: () => RecordTypeRegistry;
  logger: Logger;
  now: () => Date;
}

/** Whether Postgres rolled the transaction back to break a deadlock. */
function isDeadlock(error: unknown): boolean {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  return cause instanceof DatabaseError && cause.code === DEADLOCK_DETECTED;
}

const DEADLOCK_DETECTED = "40P01";

/** How long a stored run may go without a visit before the daily check cancels it. */
const IDLE_LIMIT_MS = 24 * 60 * 60 * 1000;

/** The keys a second store of one run or visit breaks. */
const VISIT_KEY = "process_run_visits_run_id_visit_pk";
const RUN_KEY = "process_runs_pkey";

/** Why a stored run ended before its end, as its readers see it. */
const PERSON_LEFT_REASON = "The person left the process before its end.";

export function createScreenRunStore(dependencies: ScreenRunStoreDependencies): ScreenRunStore {
  const { transact, now } = dependencies;
  const cancel = (tx: Tx, ids: readonly string[]) =>
    manualRunRepository(tx).cancelRuns(
      ids,
      now(),
      "cancelled_because_person_left",
      PERSON_LEFT_REASON,
    );
  return {
    storeChange: async (ctx, process, change) => {
      const attempt = async () => {
        for (const { step } of change.actions)
          dependencies.actions[step.action.name]!.authorize?.(ctx);
        // Before the transaction: the record port reads on its own connection, which a held lock must not wait on.
        await checkSelections(dependencies, ctx, change);
        return transact((tx) => storeChangeIn(dependencies, tx, ctx, process, change));
      };
      try {
        return await attempt().catch((error: unknown) => {
          // A task answer and an event moving that task lock its record and task in turn; a
          // rolled-back attempt left nothing behind, so the change goes again, once, checks first.
          if (!isDeadlock(error)) throw error;
          dependencies.logger.info(
            { screenRunId: change.screenRunId, taskId: change.answeredTaskId, outcome: "deadlock" },
            "Screen run change tried again",
          );
          return attempt();
        });
      } catch (error) {
        // Another instance stored the same run or visit first.
        if (isUniqueViolation(error, VISIT_KEY) || isUniqueViolation(error, RUN_KEY)) {
          throw new ApplicationError("CONFLICT", "This page has already been answered.");
        }
        throw error;
      }
    },
    cancelLeftRuns: async (ids) => (ids.length === 0 ? [] : transact((tx) => cancel(tx, ids))),
    cancelIdleRuns: () =>
      transact(async (tx) => {
        const idle = await manualRunRepository(tx).lockIdleRuns(
          new Date(now().getTime() - IDLE_LIMIT_MS),
        );
        return (await cancel(tx, idle)).length;
      }),
    readRun: async (ctx, id) => {
      const readsAll = (await ctx.recordScope("process_run", "read")) === "all";
      const startedBy = readsAll ? null : ctx.user?.userId;
      if (startedBy === undefined) return null;
      return manualRunRepository(dependencies.orm).readRun(id, startedBy);
    },
    readStartedRun: (userId, id) => manualRunRepository(dependencies.orm).readRun(id, userId),
    readRunOfTask: async (taskId) => {
      const runs = manualRunRepository(dependencies.orm);
      const runId = await runs.findRunOfTask(taskId);
      return runId ? runs.readRun(runId, null) : null;
    },
    startEventRun: (tx, process, start) => startEventRunIn(dependencies, tx, process, start),
    holdsOpenPage: (tx, taskIds) => manualRunRepository(tx).holdsOpenPage(taskIds),
  };
}

/** Why an event process's run was cancelled, as its readers see it. */
const ASSIGNEE_REMOVED_REASON = "Nobody can take the step any more.";

/** Why a page's task was cancelled when its step went to someone else. */
const REASSIGNED_REASON = "The step went to someone else.";

async function startEventRunIn(
  dependencies: ScreenRunStoreDependencies,
  tx: Tx,
  process: CheckedManualProcess,
  start: EventRunStart,
): Promise<EventRunOutcome> {
  const { tasks, now } = dependencies;
  const runs = manualRunRepository(tx);
  // Processes first, then tasks, employees and the run, in the order a reset and a task's answer take them.
  const definition = await retainDefinition(tx, process);
  const current = await runs.findRunInProgress(
    definition.processId,
    start.recordType,
    start.recordId,
  );
  if (current?.taskId) await tasks.lockInTransaction(tx, [current.taskId]);
  await dependencies.employees.trusted(tx).holdWrites();
  if (current) {
    const locked = await runs.lockRun(current.id);
    // Answered or ended while its task was being locked: the answer decided where it goes.
    const open = await runs.findRunInProgress(
      definition.processId,
      start.recordType,
      start.recordId,
    );
    const taskId = open?.id === current.id ? open.taskId : null;
    if (!locked || !taskId || taskId !== current.taskId) {
      return { outcome: "assignee_kept", runId: current.id };
    }
    return reassignOpenPage(
      dependencies,
      tx,
      process,
      { id: current.id, ...locked },
      { ...open!, taskId },
    );
  }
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
  dependencies: ScreenRunStoreDependencies,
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
  await runs.setVisitTask(run.id, open.visit, taskId);
  return { outcome: "assignee_changed", runId: run.id, taskId };
}

async function storeChangeIn(
  dependencies: ScreenRunStoreDependencies,
  tx: Tx,
  ctx: SecurityContext,
  process: CheckedManualProcess,
  change: PlannedChange,
): Promise<StoredChange> {
  const { now } = dependencies;
  // The task first, as its other changes lock it before its run.
  if (change.answeredTaskId) await markAnswered(dependencies, tx, ctx, change.answeredTaskId);
  // Before employee writes, in the order a workspace reset takes processes, then employments.
  const definition = change.stored ? null : await retainDefinition(tx, process);
  const givesTask =
    change.next !== null && (change.next.step.assignee !== null || change.answeredTaskId !== null);
  // A first save names employees, as actions and tasks may, whose deletion takes this lock before their rows.
  if (!change.stored || change.actions.length > 0 || givesTask) {
    await dependencies.employees.trusted(tx).holdWrites();
  }
  const runs = manualRunRepository(tx);
  const { run, starterEmployeeId } = definition
    ? await insertRun(dependencies, tx, process, change, definition)
    : await answerStoredRun(tx, change);
  const created = await runActions(dependencies, tx, ctx, change, run);
  // The run keeps the created ids, which a record type may make of any length.
  if (actionVisitBytesOf(change.actions, created) > change.retainedBytesLeft) {
    throw new ApplicationError("CONFLICT", "This screen run is too long: open the process again.");
  }
  if (!change.next) {
    await runs.finishRun(change.screenRunId, now());
    return { created, nextTask: null };
  }
  const { step, visit } = change.next;
  // After a task's answer, a page without an assignee goes back to whoever started the run.
  const assigneeEmployeeId = step.assignee
    ? await pageAssignee(dependencies, tx, step.assignee, run)
    : change.answeredTaskId && starterEmployeeId;
  if (step.assignee && !assigneeEmployeeId) {
    throw new ApplicationError("CONFLICT", "Nobody can take the next step.");
  }
  const processKey = `${process.moduleId}/${process.key}`;
  const nextTask = assigneeEmployeeId
    ? {
        id: await createPageTask(dependencies, tx, { run, processKey, step, assigneeEmployeeId }),
        assigneeEmployeeId,
      }
    : null;
  await runs.insertVisits(change.screenRunId, [
    { visit, stepKey: step.key, result: null, values: {}, visitedAt: now(), taskId: nextTask?.id },
  ]);
  return { created, nextTask };
}

/** Marks done the page task a result answers, as its assignee: a task done meanwhile has its page answered. */
async function markAnswered(
  { tasks }: ScreenRunStoreDependencies,
  tx: Tx,
  ctx: SecurityContext,
  taskId: string,
): Promise<void> {
  try {
    await tasks.markDoneInTransaction(ctx, tx, taskId);
  } catch (error) {
    if (error instanceof ApplicationError && error.code === "CONFLICT") {
      throw new ApplicationError("CONFLICT", "This page has already been answered.");
    }
    if (error instanceof ApplicationError && error.code === "NOT_FOUND") {
      throw new ApplicationError("NOT_FOUND", "No task has this id.");
    }
    throw error;
  }
}

/**
 * Runs the change's actions in order as Broccoli, with the person as history author, each visit
 * stored with the record it created, which later steps and the run's subject read; returns those
 * ids by visit.
 */
async function runActions(
  dependencies: ScreenRunStoreDependencies,
  tx: Tx,
  ctx: SecurityContext,
  change: PlannedChange,
  run: ProcessActionRun,
): Promise<Map<number, string>> {
  const { now } = dependencies;
  const runs = manualRunRepository(tx);
  let latestValues: Record<string, StepValues> = { ...change.latestValues };
  let subjectId = change.subjectId;
  const created = new Map<number, string>();
  for (const { visit, step } of change.actions) {
    const registration = dependencies.actions[step.action.name]!;
    const system = PrincipalSecurityContext.system();
    const outcome = await registration.run(system, tx, {
      run,
      step: { key: step.key },
      params: parsedParams(registration, step, latestValues, run.recordId),
      author: ctx,
      cause: { kind: "PROCESS_RUN_STEP", ref: `${change.screenRunId}/${visit}` },
    });
    requireDeclaredType(step.action.name, registration.creates, outcome);
    const recordId = outcome?.createdRecord.recordId ?? null;
    // A computed key, not an assignment, so a step keyed `__proto__` stays an own entry.
    latestValues = { ...latestValues, [step.key]: recordId ? { recordId } : {} };
    if (recordId) created.set(visit, recordId);
    if (outcome && subjectId === null) {
      subjectId = recordId;
      Object.assign(run, await subjectOf(dependencies, tx, outcome.createdRecord));
      await runs.setSubject(change.screenRunId, run);
    }
    await runs.insertVisits(change.screenRunId, [
      { visit, stepKey: step.key, result: null, values: latestValues[step.key]!, visitedAt: now() },
    ]);
  }
  return created;
}

/** The step's params with their references resolved, as its action's schema parses them. */
function parsedParams(
  registration: ProcessActionRegistration<unknown>,
  step: CheckedActionStep,
  latestValues: Readonly<Record<string, StepValues>>,
  subjectId: string,
): unknown {
  // Entries, not assignments, so a param named `__proto__` stays an own property.
  const params = Object.fromEntries(
    Object.entries(step.action.params).map(([name, param]) => [
      name,
      resolvedParam(param, latestValues, subjectId),
    ]),
  );
  const parsed = registration.params.safeParse(params);
  if (!parsed.success) {
    throw new ApplicationError("INVALID_INPUT", "The page's values do not fit the step's action.", [
      { field: "stateJson", code: "invalid_value" },
    ]);
  }
  return parsed.data;
}

/** Refuses a created record of another type than the action declares, which later steps would misread. */
function requireDeclaredType(
  action: string,
  creates: string | undefined,
  outcome: void | ProcessActionResult,
): void {
  const createdType = outcome?.createdRecord.recordType;
  if (createdType !== undefined && createdType !== creates) {
    throw new Error(
      `Action ${action} returned a ${createdType} record, but declares that it creates ${creates ?? "none"}.`,
    );
  }
}

/** The run as its actions and page tasks see it, and the employee who started it. */
interface ChangedRun {
  run: ProcessActionRun & PageTaskRun;
  starterEmployeeId: string | null;
}

/** Locks the stored run and gives its open visit the result; refused when it ended or was answered meanwhile. */
async function answerStoredRun(tx: Tx, change: PlannedChange): Promise<ChangedRun> {
  const runs = manualRunRepository(tx);
  const locked = await runs.lockRun(change.screenRunId);
  if (locked?.status !== "in_progress") {
    throw new ApplicationError("NOT_FOUND", "There is no such screen run.");
  }
  const answered = change.visits.at(-1 - change.actions.length)!;
  if (!(await runs.answerVisit(change.screenRunId, answered))) {
    throw new ApplicationError("CONFLICT", "This page has already been answered.");
  }
  const { startedByEmployeeId, recordType, recordId, subjectEmployeeId } = locked;
  return {
    run: { id: change.screenRunId, recordType, recordId, subjectEmployeeId, triggerEvent: null },
    starterEmployeeId: startedByEmployeeId,
  };
}

/** The stored process and version of the process's declaration, stored first if new. */
function retainDefinition(tx: Tx, process: CheckedManualProcess) {
  return manualRunRepository(tx).retainDefinition({
    key: `${process.moduleId}/${process.key}`,
    name: process.menu?.label ?? process.key,
    definition: process.declaration,
  });
}

/**
 * Stores the run at its first change: the run about its subject, and every visit so far; NOT_FOUND
 * when its starter's employee was deleted since it opened.
 */
async function insertRun(
  dependencies: ScreenRunStoreDependencies,
  tx: Tx,
  process: CheckedManualProcess,
  change: PlannedChange,
  { processId, versionId }: { processId: string; versionId: string },
): Promise<ChangedRun> {
  const runs = manualRunRepository(tx);
  const { userId, employeeId } = change.starter;
  if (
    employeeId &&
    !(await dependencies.employees.trusted(tx).read([employeeId])).has(employeeId)
  ) {
    throw new ApplicationError("NOT_FOUND", "There is no such screen run.");
  }
  const subject =
    change.subjectId !== null
      ? await subjectOf(dependencies, tx, {
          recordType: process.subjectRecordType!,
          recordId: change.subjectId,
        })
      : starterSubject(userId, employeeId);
  await runs.insertRun({
    id: change.screenRunId,
    processId,
    processVersionId: versionId,
    ...subject,
    startedByUserId: userId,
    startedByEmployeeId: employeeId,
    startDay: dateInLondon(dependencies.now()),
  });
  await runs.insertVisits(
    change.screenRunId,
    change.visits.slice(0, -change.actions.length || undefined),
  );
  return {
    run: { id: change.screenRunId, ...subject, triggerEvent: null },
    starterEmployeeId: employeeId,
  };
}

/** The person who started the run, as its subject when it has no record: their employee, else their user. */
function starterSubject(userId: string, employeeId: string | null) {
  return employeeId
    ? { recordType: "employee", recordId: employeeId, subjectEmployeeId: employeeId }
    : { recordType: "user", recordId: userId, subjectEmployeeId: null };
}

/** A record as a run's subject, with the employee it is about when its type tells processes. */
async function subjectOf(
  { recordTypes }: ScreenRunStoreDependencies,
  tx: Tx,
  record: { recordType: string; recordId: string },
) {
  const capabilities = recordTypes()[record.recordType as RecordType]?.processes;
  const subjects = await capabilities?.readSubjects(tx, [record.recordId]);
  return { ...record, subjectEmployeeId: subjects?.get(record.recordId) ?? null };
}

/**
 * Re-reads as the person each record a list selection gives an action, so a forged id they cannot
 * read changes nothing. A selection is a page step's value, which no action changes.
 */
async function checkSelections(
  { recordTypes }: ScreenRunStoreDependencies,
  ctx: SecurityContext,
  change: PlannedChange,
): Promise<void> {
  const selected = new Map<string, Set<string>>();
  for (const param of change.actions.flatMap(({ step }) => Object.values(step.action.params))) {
    const recordType = selectedRecordTypeOf(param, change.steps);
    // A selection is a `$step` reference, which never reads the subject.
    const value = recordType && resolvedParam(param, change.latestValues, "");
    if (recordType && typeof value === "string") {
      selected.set(recordType, (selected.get(recordType) ?? new Set()).add(value));
    }
  }
  for (const [recordType, ids] of selected) {
    if (!(await allReadable(ctx, recordTypes(), recordType, [...ids]))) {
      throw new ApplicationError("INVALID_INPUT", "A value is not an id of its record type.", [
        { field: "stateJson", code: "invalid_value" },
      ]);
    }
  }
}

/** Whether the person can read every one of these records, read in one go. */
async function allReadable(
  ctx: SecurityContext,
  registry: RecordTypeRegistry,
  recordType: string,
  ids: string[],
): Promise<boolean> {
  try {
    const port = createRecordPortService(registry);
    const rows = await port.readRecordsByIds(ctx, recordType as RecordType, ids, []);
    return rows.length === ids.length;
  } catch (error) {
    // Without any read grant on the type, the record is as unknown as a missing one.
    if (error instanceof ApplicationError && error.code === "FORBIDDEN") return false;
    throw error;
  }
}
