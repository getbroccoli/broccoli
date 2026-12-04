import { DrizzleQueryError } from "drizzle-orm";
import { DatabaseError } from "pg";
import { ApplicationError, type Logger } from "@broccoli/sdk";
import { dateInLondon } from "@broccoli/sdk/dates";
import { isUniqueViolation, type Orm, type Transact, type Tx } from "@broccoli/sdk/db";
import type { Employees } from "@broccoli/sdk/employees";
import type { ProcessActionRun } from "@broccoli/sdk/processes";
import type { RecordTypeRegistry } from "@broccoli/sdk/records";
import type { SecurityContext } from "@broccoli/sdk/security";

import type { TaskService } from "../../tasks";
import {
  manualRunRepository,
  pageTaskVisitRepository,
  type RunToEnd,
  type StoredManualRun,
} from "../db";
import {
  actionVisitBytesOf,
  type CheckedManualProcess,
  type PlannedChange,
  type RegisteredActions,
} from "../domain";
import type { PeoplePort } from "../ports";
import { createEventRunStore, type EventRunStore } from "./eventRunStore";
import { createPageTask, pageAssignee, type PageTaskRun } from "./pageTasks";
import { createScreenRunActions, type ScreenRunActions } from "./screenRunActions";
import { holdProcesses, retainDefinition, subjectOf } from "./storedRuns";

/**
 * Stores the runs of manual processes: a run with every visit so far at its first change, each
 * later result, and the actions they run as Broccoli, all in one transaction per result.
 */
export interface ScreenRunStore extends EventRunStore {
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
}

/**
 * What a stored change made: the records its actions created, by visit, the record type of the
 * run's subject after them, and the next page's task.
 */
export interface StoredChange {
  created: Map<number, string>;
  subjectRecordType: string;
  nextTask: { id: string; assigneeEmployeeId: string } | null;
}

export interface ScreenRunStoreDependencies {
  /** The build's module processes, whose event-started ones a change's actions may move. */
  processes: readonly CheckedManualProcess[];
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

/** How long a stored run may go without a visit before the daily check cancels it. */
const IDLE_LIMIT_MS = 24 * 60 * 60 * 1000;

/** The keys a second store of one run or visit breaks. */
const VISIT_KEY = "process_run_visits_run_id_visit_pk";
const RUN_KEY = "process_runs_pkey";

/** Why a stored run ended before its end, as its readers see it. */
const PERSON_LEFT_REASON = "The person left the process before its end.";

export function createScreenRunStore(dependencies: ScreenRunStoreDependencies): ScreenRunStore {
  const { transact, now } = dependencies;
  const actions = createScreenRunActions(dependencies);
  // A run whose task is still to do waits for its assignee; one whose task is gone, with its assignee, ends.
  const unheld = async (tx: Tx, toEnd: readonly RunToEnd[]) => {
    const taskIds = toEnd.flatMap(({ taskId }) => (taskId ? [taskId] : []));
    const tasks = await dependencies.tasks.readTasksInTransaction(tx, taskIds);
    const waiting = new Set(tasks.filter(({ status }) => status === "to_do").map(({ id }) => id));
    return toEnd.filter(({ taskId }) => !taskId || !waiting.has(taskId)).map(({ id }) => id);
  };
  const cancel = async (tx: Tx, toEnd: readonly RunToEnd[]) => {
    const ids = await unheld(tx, toEnd);
    return manualRunRepository(tx).cancelRuns(
      ids,
      now(),
      "cancelled_because_person_left",
      PERSON_LEFT_REASON,
    );
  };
  return {
    ...createEventRunStore(dependencies),
    storeChange: async (ctx, process, change) => {
      const attempt = async () => {
        for (const { step } of change.actions)
          dependencies.actions[step.action.name]!.authorize?.(ctx);
        await actions.checkSelections(ctx, change);
        return transact((tx) => storeChangeIn(dependencies, actions, tx, ctx, process, change));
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
    cancelLeftRuns: async (ids) =>
      ids.length === 0
        ? []
        : transact(async (tx) => cancel(tx, await manualRunRepository(tx).lockLeftRuns(ids))),
    cancelIdleRuns: () =>
      transact(async (tx) => {
        const runs = manualRunRepository(tx);
        const before = new Date(now().getTime() - IDLE_LIMIT_MS);
        // Unlocked first, so runs a task still holds are not locked against their answers.
        const candidates = await unheld(tx, await runs.findIdleRuns(before));
        return (await cancel(tx, await runs.lockIdleRuns(before, candidates))).length;
      }),
    readRun: async (ctx, id) => {
      const readsAll = (await ctx.recordScope("process_run", "read")) === "all";
      const startedBy = readsAll ? null : ctx.user?.userId;
      if (startedBy === undefined) return null;
      return manualRunRepository(dependencies.orm).readRun(id, startedBy);
    },
    readStartedRun: (userId, id) => manualRunRepository(dependencies.orm).readRun(id, userId),
    readRunOfTask: async (taskId) => {
      const runId = await pageTaskVisitRepository(dependencies.orm).findRunOfTask(taskId);
      return runId ? manualRunRepository(dependencies.orm).readRun(runId, null) : null;
    },
  };
}

/** Whether Postgres rolled the transaction back to break a deadlock. */
function isDeadlock(error: unknown): boolean {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  return cause instanceof DatabaseError && cause.code === DEADLOCK_DETECTED;
}

/** Postgres's code for a transaction it rolled back to break a deadlock. */
const DEADLOCK_DETECTED = "40P01";

async function storeChangeIn(
  dependencies: ScreenRunStoreDependencies,
  actions: ScreenRunActions,
  tx: Tx,
  ctx: SecurityContext,
  process: CheckedManualProcess,
  change: PlannedChange,
): Promise<StoredChange> {
  const { now } = dependencies;
  const employees = dependencies.employees.trusted(tx);
  await holdProcesses(dependencies.processes, tx, process, change);
  if (change.answeredTaskId) {
    // Employments, as a deletion takes them before its employees' tasks; then the task, then the run.
    await employees.holdWrites();
    await markAnswered(dependencies, tx, ctx, change.answeredTaskId);
  }
  // Before employee writes, in the order a workspace reset takes processes, then employments.
  const definition = change.stored ? null : await retainDefinition(tx, process);
  const givesTask = change.next !== null && change.next.step.assignee !== null;
  // A first save names employees, as actions and tasks may, whose deletion takes this lock before their rows.
  if (!change.answeredTaskId && (!change.stored || change.actions.length > 0 || givesTask)) {
    await employees.holdWrites();
  }
  const runs = manualRunRepository(tx);
  const { run, starterEmployeeId } = definition
    ? await insertRun(dependencies, tx, process, change, definition)
    : await answerStoredRun(tx, change);
  const created = await actions.runActions(tx, ctx, change, run);
  // The run keeps the created ids, which a record type may make of any length.
  if (actionVisitBytesOf(change.actions, created) > change.retainedBytesLeft) {
    throw new ApplicationError("CONFLICT", "This screen run is too long: open the process again.");
  }
  if (!change.next) {
    await runs.finishRun(change.screenRunId, now());
    return { created, subjectRecordType: run.recordType, nextTask: null };
  }
  const nextTask = await openNextPage(dependencies, tx, process, change, {
    run,
    starterEmployeeId,
  });
  return { created, subjectRecordType: run.recordType, nextTask };
}

/**
 * Opens the change's next page: as a task for its step's assignee, or, after a task's answer, for
 * the employee who started the run; else for the starter to see at once.
 */
async function openNextPage(
  dependencies: ScreenRunStoreDependencies,
  tx: Tx,
  process: CheckedManualProcess,
  change: PlannedChange,
  { run, starterEmployeeId }: ChangedRun,
): Promise<StoredChange["nextTask"]> {
  const { step, visit } = change.next!;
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
  await manualRunRepository(tx).insertVisits(change.screenRunId, [
    {
      visit,
      stepKey: step.key,
      result: null,
      values: {},
      visitedAt: dependencies.now(),
      taskId: nextTask?.id,
    },
  ]);
  return nextTask;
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
  const { startedByEmployeeId, recordType, recordId, subjectEmployeeId, triggerEvent } = locked;
  return {
    run: { id: change.screenRunId, recordType, recordId, subjectEmployeeId, triggerEvent },
    starterEmployeeId: startedByEmployeeId,
  };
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
    ? {
        recordType: "employee",
        recordId: employeeId,
        subjectEmployeeId: employeeId,
        subjectIsStarter: true,
      }
    : { recordType: "user", recordId: userId, subjectEmployeeId: null, subjectIsStarter: true };
}
