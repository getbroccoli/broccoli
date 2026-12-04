import { randomUUID } from "node:crypto";
import { ApplicationError, type Logger, parseUuid } from "@broccoli/sdk";
import { dateInLondon } from "@broccoli/sdk/dates";
import type { ManualLayout } from "@broccoli/sdk/processes";
import type { RecordType, RecordTypeRegistry } from "@broccoli/sdk/records";
import type { SecurityContext, SignedInUser } from "@broccoli/sdk/security";
import type { Orm, Transact, Tx } from "@broccoli/sdk/db";
import type { Employees } from "@broccoli/sdk/employees";
import type { PublishedEvent } from "@broccoli/sdk/events";
import type { PageSpec } from "@broccoli/web-sdk/pages";

import { createRecordPortService } from "../../records";
import type { TaskService } from "../../tasks";
import {
  type CheckedManualProcess,
  type CheckedPageStep,
  type CheckedStep,
  type CommittedOutcome,
  createScreenRuns,
  currentPageState,
  eventAboutRecord,
  handOffAtStart,
  matchDeclaredEventStarts,
  newScreenRun,
  openVisitOf,
  planResult,
  type RegisteredActions,
  type OpenVisit,
  type PlannedResult,
  type ResultOutcome,
  type ScreenRun,
  type ScreenRunStarter,
  type TriggeringEvents,
  type Visit,
  withToday,
} from "../domain";
import type { StoredManualRun } from "../db";
import type { PeoplePort } from "../ports";
import { createScreenRunChanges } from "./screenRunChanges";
import { PROCESS_PAGE_TO_DO } from "./pageTasks";
import { createScreenRunStore, type StoredChange } from "./screenRunStore";

/** Opens the manual processes modules declare as screen runs, which store nothing. */
export interface ManualProcessService {
  /** The manual processes a signed-in person may start in the app, by menu position. */
  listManualProcesses: (ctx: SecurityContext) => ManualProcess[];
  /**
   * Opens a screen run of the process for the signed-in person at its first page, about the record
   * when one is named; a first page with an assignee is stored at once as their task instead, and
   * the screen run ends. NOT_FOUND for a process the build does not run or that starts on an event,
   * a record the person cannot read, or a record named for a process whose links name none;
   * CONFLICT when nobody can take the first page.
   */
  startScreenRun: (ctx: SecurityContext, start: ScreenRunStart) => Promise<ScreenRunMove>;
  /**
   * Gives the open visit of the signed-in person's screen run a result, with the values its step
   * reads from the page's state, and returns the run at the next step's page, or the id of the run
   * the result ended. A result leading to action steps stores the run with every visit so far and
   * runs them as Broccoli, with the person as history author, before the next page shows; from then
   * on every result is stored. NOT_FOUND for a run gone or someone else's; CONFLICT for a visit no
   * longer open or a run that would pass its visit or value limit; INVALID_INPUT for a result the
   * step does not offer, a value that is not an id of its record type or that the person cannot
   * read, or params the action refuses; an action's own refusal as it gave it.
   */
  submitScreenRunResult: (ctx: SecurityContext, given: ScreenRunResult) => Promise<ScreenRunMove>;
  /**
   * The signed-in person's run again: their screen run still open, or a stored run they started at
   * its open visit when no task holds it; waiting while a task does, with its id when the task is
   * theirs; the id of a run that ended. NOT_FOUND for anything else.
   */
  resumeScreenRun: (ctx: SecurityContext, id: string) => Promise<ScreenRunResume>;
  /** The page a task gives its assignee, for that assignee while the task is to do; null otherwise. */
  readTaskPage: (ctx: SecurityContext, taskId: string) => Promise<TaskPage | null>;
  /**
   * The task's assignee gives its page a result, as a starter gives a stored run's: the task is
   * marked done, the actions run with the assignee as history author, and the next page goes as a
   * task to its assignee, or to the employee who started the run when the step names none.
   * NOT_FOUND for a task the caller does not hold, that gives no page, or whose process the build
   * no longer runs; CONFLICT for a task done, a visit no longer open, or a next page nobody can
   * take; INVALID_INPUT as for a screen run's result.
   */
  submitTaskPageResult: (ctx: SecurityContext, given: TaskPageResult) => Promise<TaskPageMove>;
  /**
   * Trusted, in the events' transaction: starts the module processes they trigger, one run per
   * record, or gives a run's open page to whoever its step's rule names now.
   */
  startRunsOnEvents: (
    ctx: SecurityContext,
    tx: Tx,
    events: readonly PublishedEvent[],
  ) => Promise<void>;
  /** In the events' transaction: refuses a page task marked done other than through its page. */
  refuseDonePageTasks: (tx: Tx, events: readonly PublishedEvent[]) => Promise<void>;
  /**
   * Drops the signed-in person's screen run and returns its id, cancelling it if stored;
   * NOT_FOUND when gone or someone else's.
   */
  closeScreenRun: (ctx: SecurityContext, id: string) => Promise<{ closedScreenRunId: string }>;
  /** A stored run with its visits, for whoever started it and those who read every run; null otherwise. */
  readManualProcessRun: (ctx: SecurityContext, id: string) => Promise<ManualProcessRun | null>;
  /** Trusted, for the daily job: cancels stored runs whose latest visit is more than a day old; returns how many. */
  cancelIdleRuns: (ctx: SecurityContext) => Promise<number>;
}

/** A stored run of a manual process with its visits in order. */
export interface ManualProcessRun {
  id: string;
  process: ManualProcess;
  status: "in_progress" | "finished" | "cancelled";
  visits: ManualProcessRunVisit[];
}

/** A visit of a stored run: a page's with its result and values, or an action step's. */
export interface ManualProcessRunVisit {
  visit: number;
  stepKey: string;
  result: string | null;
  values: Record<string, string | null>;
}

/** A manual process as the app menu and its link see it. */
export interface ManualProcess {
  /** `<moduleId>/<key>`. */
  id: string;
  moduleId: string;
  key: string;
  menu: { label: string; position: number } | null;
  layout: ManualLayout;
}

/** Which process to open, and the record it is about, if any. */
export interface ScreenRunStart {
  moduleId: string;
  processKey: string;
  recordId: string | null;
}

/** An open screen run and the page its open visit shows, with the state the page starts with. */
export interface OpenedScreenRun {
  id: string;
  process: ManualProcess;
  page: { visit: number; stepKey: string; title: string; specJson: PageSpec; stateJson: unknown };
}

/** A result for a screen run's visit, with the page's state when it was given. */
export interface ScreenRunResult {
  screenRunId: string;
  visit: number;
  result: string;
  state: unknown;
}

/**
 * Where a result took the run: the next page, or the end of the screen run, with the task its next
 * page became when that task is the person's own.
 */
export type ScreenRunMove =
  | { screenRun: OpenedScreenRun; endedScreenRunId: null; nextTaskId: null }
  | { screenRun: null; endedScreenRunId: string; nextTaskId: string | null };

/** A run resumed: its page, or waiting for a task, or the id of a run that ended. */
export interface ScreenRunResume {
  screenRun: OpenedScreenRun | null;
  waiting: boolean;
  nextTaskId: string | null;
  endedScreenRunId: string | null;
}

/** The page a task gives its assignee. */
export interface TaskPage {
  taskId: string;
  process: ManualProcess;
  page: OpenedScreenRun["page"];
}

/** A result for a task's page visit, with the page's state when it was given. */
export interface TaskPageResult {
  taskId: string;
  visit: number;
  result: string;
  state: unknown;
}

/** The task answered, and the task the next page became when it is the person's own. */
export interface TaskPageMove {
  taskId: string;
  nextTaskId: string | null;
}

export interface ManualProcessServiceDependencies {
  orm: Orm;
  transact: Transact;
  /** The manual processes of the build's modules, as startup checked them. */
  processes: readonly CheckedManualProcess[];
  /** The actions modules registered, which action steps run. */
  actions: RegisteredActions;
  /** Held while a stored run that names employees changes, as deleting one takes it first. */
  employees: Employees;
  /** Every registered record type, read on each start: a subject is read through its record port. */
  recordTypes: () => RecordTypeRegistry;
  /** Gives pages to people as tasks. */
  tasks: TaskService;
  /** Who a page step's assignee rule names. */
  people: PeoplePort;
  /** The events that may start a process, by type. */
  triggeringEvents: TriggeringEvents;
  logger: Logger;
  /** The clock: when a screen run goes idle, and today in London for its pages. */
  now?: () => Date;
  newId?: () => string;
}

export function createManualProcessService(
  dependencies: ManualProcessServiceDependencies,
): ManualProcessService {
  const { processes, recordTypes, logger, tasks, triggeringEvents } = dependencies;
  const { now = () => new Date(), newId = randomUUID } = dependencies;
  const byId = new Map(processes.map((process) => [idOf(process), process]));
  // People start manual processes; events start the others.
  const manual = processes.filter(({ eventTrigger }) => !eventTrigger);
  const onEvents = processes.filter(({ eventTrigger }) => eventTrigger);
  const menuOrder = [...manual].sort(byMenuPosition).map(manualProcessOf);
  // Each checked step belongs to one process: a visit's step names the run's process.
  const processOf = new Map<CheckedStep, CheckedManualProcess>(
    processes.flatMap((process) => process.steps.map((step) => [step, process] as const)),
  );
  const store = createScreenRunStore({ ...dependencies, now });
  // A person's 21st run crowds out their least recently used one, which ends if it was stored.
  const evicted: string[] = [];
  const canonicalId = (recordType: string, id: string) =>
    recordTypes()[recordType as RecordType]?.canonicalId(id) ?? null;
  const screenRuns = createScreenRuns({
    now,
    newId,
    canonicalId,
    onEvicted: (id) => evicted.push(id),
  });
  const changes = createScreenRunChanges({ store, screenRuns, logger });
  const pageOf = (step: CheckedPageStep, visit: number, state: unknown) => ({
    visit,
    stepKey: step.key,
    title: step.page.title,
    specJson: withToday(step.page.spec, dateInLondon(now())),
    stateJson: state,
  });
  const opened = (visit: OpenVisit): OpenedScreenRun => ({
    id: visit.screenRunId,
    process: manualProcessOf(processOf.get(visit.step)!),
    page: pageOf(visit.step, visit.number, visit.state),
  });
  const moved = (outcome: MoveOutcome, screenRunId: string, visit: number, result: string) =>
    moveOf(outcome, { screenRunId, visit, result }, opened, logger);
  /** The task's run as its assignee sees it, or why there is none. */
  const taskRun = async (ctx: SecurityContext, taskId: string): Promise<TaskRun> => {
    const employeeId = ctx.user?.employeeId;
    const id = parseUuid(taskId);
    const stored = employeeId && id ? await store.readRunOfTask(id) : null;
    const task = stored && (await readOwnTask(tasks, ctx, id!));
    const process = stored && byId.get(stored.processKey);
    if (!stored || !task || !process) return { found: "no_task" };
    const open = stored.visits.at(-1)!;
    if (task.status !== "to_do" || stored.status !== "in_progress" || open.taskId !== id) {
      return { found: "answered" };
    }
    const run = rebuiltRun(
      process,
      stored,
      { userId: ctx.user!.userId, employeeId: employeeId! },
      now,
    );
    return run ? { found: "open", process, stored, run } : { found: "no_task" };
  };
  return {
    listManualProcesses: (ctx) => {
      signedInUserId(ctx);
      return menuOrder;
    },
    startScreenRun: async (ctx, start) => {
      const userId = signedInUserId(ctx);
      const found = byId.get(`${start.moduleId}/${start.processKey}`);
      const process = found?.eventTrigger ? undefined : found;
      const subject = process && (await readableSubject(ctx, process, start.recordId, recordTypes));
      if (!process || subject === undefined) {
        // Only ids the build declares: the caller's own text stays out of the logs.
        const declared = process && { moduleId: process.moduleId, processKey: process.key };
        logger.info(
          { ...declared, outcome: process ? "subject_not_found" : "process_not_found" },
          "Screen run refused",
        );
        throw new ApplicationError("NOT_FOUND", "There is no such process.");
      }
      const starter = { userId, employeeId: signedInUser(ctx).employeeId };
      const subjectId = subject?.recordId ?? null;
      const logged = {
        moduleId: process.moduleId,
        processKey: process.key,
        userId,
        recordType: subject?.recordType,
      };
      if ((process.steps[0] as CheckedPageStep).assignee) {
        // Its first page goes to someone as a task: the run is stored at once, and no screen opens.
        const id = newId();
        const change = handOffAtStart(id, starter, process.steps, subjectId);
        const { nextTask } = await store
          .storeChange(ctx, process, change)
          .catch((error: unknown) => {
            const outcome = error instanceof ApplicationError ? error.code : "failed";
            logger.info({ ...logged, outcome }, "Screen run refused");
            throw error;
          });
        logger.info(
          { ...logged, screenRunId: id, nextTaskId: nextTask?.id },
          "Screen run started as a task",
        );
        return { screenRun: null, endedScreenRunId: id, nextTaskId: ownTaskId(ctx, nextTask) };
      }
      const visit = screenRuns.start(starter, process.steps, subjectId);
      await changes.cancelCrowdedOut(evicted.splice(0));
      logger.info(
        { ...logged, screenRunId: visit.screenRunId, stepKey: visit.step.key },
        "Screen run started",
      );
      return { screenRun: opened(visit), endedScreenRunId: null, nextTaskId: null };
    },
    submitScreenRunResult: async (ctx, { screenRunId, visit, result, state }) => {
      const given = screenRuns.giveResult(signedInUserId(ctx), screenRunId, {
        visit,
        result,
        state,
      });
      if (given.outcome !== "change_planned") return moved(given, screenRunId, visit, result);
      const { change } = given;
      const process = processOf.get(change.steps.values().next().value!)!;
      const { committed, nextTask } = await changes.save(ctx, process, change, { visit, result });
      const move = moved(committed, screenRunId, visit, result);
      return move.screenRun ? move : { ...move, nextTaskId: ownTaskId(ctx, nextTask) };
    },
    resumeScreenRun: async (ctx, id) => {
      const user = signedInUser(ctx);
      const live = screenRuns.currentVisit(user.userId, id);
      if (live) return { ...RESUMED, screenRun: opened(live) };
      const runId = parseUuid(id);
      const stored = runId && (await store.readStartedRun(user.userId, runId));
      const process = stored && byId.get(stored.processKey);
      if (!stored || !process) {
        logger.info({ outcome: "screen_run_not_found" }, "Screen run not resumed");
        throw new ApplicationError("NOT_FOUND", "There is no such screen run.");
      }
      if (stored.status !== "in_progress") return { ...RESUMED, endedScreenRunId: runId };
      const { taskId } = stored.visits.at(-1)!;
      if (taskId) {
        const task = await readOwnTask(tasks, ctx, taskId);
        return {
          ...RESUMED,
          waiting: true,
          nextTaskId: task?.assigneeEmployeeId === user.employeeId ? taskId : null,
        };
      }
      const run = rebuiltRun(
        process,
        stored,
        { userId: user.userId, employeeId: user.employeeId },
        now,
      );
      if (!run) throw new ApplicationError("NOT_FOUND", "There is no such screen run.");
      const visit = screenRuns.resume(runId, run);
      await changes.cancelCrowdedOut(evicted.splice(0));
      logger.info(
        { screenRunId: runId, visit: visit.number, stepKey: visit.step.key },
        "Screen run resumed",
      );
      return { ...RESUMED, screenRun: opened(visit) };
    },
    readTaskPage: async (ctx, taskId) => {
      const found = await taskRun(ctx, taskId);
      if (found.found !== "open") return null;
      const open = openVisitOf(found.run);
      return {
        taskId,
        process: manualProcessOf(found.process),
        page: pageOf(open.step, open.number, currentPageState(found.run)),
      };
    },
    submitTaskPageResult: async (ctx, { taskId, visit, result, state }) => {
      const found = await taskRun(ctx, taskId);
      if (found.found === "no_task") {
        logger.info({ outcome: "task_not_found" }, "Task page result refused");
        throw new ApplicationError("NOT_FOUND", "No task has this id.");
      }
      if (found.found === "answered" || openVisitOf(found.run).number !== visit) {
        const screenRunId = found.found === "open" ? found.stored.id : null;
        logger.info(
          { taskId, screenRunId, visit, outcome: "visit_not_open" },
          "Task page result refused",
        );
        throw new ApplicationError("CONFLICT", "This page has already been answered.");
      }
      const { process, run, stored } = found;
      const planned = planResult(stored.id, run, { visit, result, state }, canonicalId, now());
      if (planned.outcome !== "change_planned") {
        throw refusedResult(planned as RefusedOutcome, stored.id, visit, logger);
      }
      const change = { ...planned.change, answeredTaskId: taskId };
      let next: StoredChange["nextTask"];
      try {
        ({ nextTask: next } = await store.storeChange(ctx, process, change));
      } catch (error) {
        const outcome = error instanceof ApplicationError ? error.code : "failed";
        logger.info(
          { taskId, screenRunId: stored.id, visit, result, outcome },
          "Task page result refused",
        );
        throw error;
      }
      logger.info(
        { taskId, screenRunId: stored.id, visit, result, nextTaskId: next?.id },
        "Task page result given",
      );
      return { taskId, nextTaskId: ownTaskId(ctx, next) };
    },
    startRunsOnEvents: async (ctx, tx, events) => {
      ctx.requireSystem();
      const declared = onEvents.map((process) => ({
        processId: idOf(process),
        trigger: process.eventTrigger!,
      }));
      for (const { processId, event, recordType, recordId } of matchDeclaredEventStarts(
        declared,
        events,
        triggeringEvents,
      )) {
        const process = byId.get(processId)!;
        const started = await store.startEventRun(tx, process, {
          id: newId(),
          recordType,
          recordId,
          triggerEvent: eventAboutRecord(event, recordId, triggeringEvents),
          startKey: `on_event:${event.id}:${recordId}`,
        });
        logger.info(
          {
            moduleId: process.moduleId,
            processKey: process.key,
            eventId: event.id,
            recordType,
            recordId,
            ...started,
          },
          "Event process run checked",
        );
      }
    },
    refuseDonePageTasks: async (tx, events) => {
      const done = events.flatMap(({ type, payload }) => {
        const change = payload as { taskId?: string; to?: string };
        return type === "tasks.task_status_changed" && change.to === "done" && change.taskId
          ? [change.taskId]
          : [];
      });
      if (await store.holdsOpenPage(tx, done)) {
        throw new ApplicationError("CONFLICT", "Open this task's page to finish it.");
      }
    },
    closeScreenRun: async (ctx, id) => {
      await changes.close(signedInUserId(ctx), id);
      return { closedScreenRunId: id };
    },
    readManualProcessRun: async (ctx, id) => {
      const runId = parseUuid(id);
      const run = runId && (await store.readRun(ctx, runId));
      return run ? storedRunOf(run) : null;
    },
    cancelIdleRuns: async (ctx) => {
      ctx.requireSystem();
      const cancelled = await store.cancelIdleRuns();
      logger.info({ cancelled }, "Idle stored screen runs cancelled");
      return cancelled;
    },
  };
}

const RESUMED: ScreenRunResume = {
  screenRun: null,
  waiting: false,
  nextTaskId: null,
  endedScreenRunId: null,
};

/** A task's run: none for the caller, its page answered, or open with the run rebuilt for them. */
type TaskRun =
  | { found: "no_task" }
  | { found: "answered" }
  | { found: "open"; process: CheckedManualProcess; stored: StoredManualRun; run: ScreenRun };

type RefusedOutcome = Parameters<typeof refusedResult>[0];

/** The new task's id when it is the caller's own, as the caller's page goes on there. */
function ownTaskId(ctx: SecurityContext, task: StoredChange["nextTask"]): string | null {
  return task && task.assigneeEmployeeId === ctx.user?.employeeId ? task.id : null;
}

/** The page task the caller holds; null for one they do not, or that gives no page. */
async function readOwnTask(tasks: TaskService, ctx: SecurityContext, taskId: string) {
  try {
    const task = await tasks.readTask(ctx, taskId);
    return task.assigneeEmployeeId === ctx.user?.employeeId && task.type === PROCESS_PAGE_TO_DO
      ? task
      : null;
  } catch (error) {
    if (error instanceof ApplicationError && error.code === "NOT_FOUND") return null;
    throw error;
  }
}

/**
 * The stored run as a screen run of the build's process, for `starter`, at its open visit; null
 * when the build's steps no longer hold a visited step or the open one is not a page.
 */
function rebuiltRun(
  process: CheckedManualProcess,
  stored: StoredManualRun,
  starter: ScreenRunStarter,
  now: () => Date,
): ScreenRun | null {
  const steps = new Map(process.steps.map((step) => [step.key, step]));
  const visits: Visit[] = [];
  for (const { visit, stepKey, result, values } of stored.visits) {
    const step = steps.get(stepKey);
    if (!step) return null;
    visits.push({ number: visit, step, result, values, visitedAt: now() });
  }
  const open = visits.at(-1);
  if (!open || open.result !== null || !("page" in open.step)) return null;
  // A run about no record is about its starter, which its pages do not show as the subject.
  const aboutStarter =
    stored.recordType === "user" ||
    (stored.recordType === "employee" &&
      process.subjectRecordType !== "employee" &&
      stored.recordId === stored.startedByEmployeeId);
  const subjectId = aboutStarter ? null : stored.recordId;
  return newScreenRun(starter, steps, subjectId, visits, true);
}

type MoveOutcome = Exclude<ResultOutcome, { outcome: "change_planned" }> | CommittedOutcome;

/** Where a result took the run, logged with only what the run holds; the error for a refusal. */
function moveOf(
  outcome: MoveOutcome,
  { screenRunId, visit, result }: { screenRunId: string; visit: number; result: string },
  opened: (visit: OpenVisit) => OpenedScreenRun,
  logger: Logger,
): ScreenRunMove {
  switch (outcome.outcome) {
    case "visit_opened":
      logger.info(
        { screenRunId, visit, result, nextStepKey: outcome.visit.step.key },
        "Screen run result given",
      );
      return { screenRun: opened(outcome.visit), endedScreenRunId: null, nextTaskId: null };
    case "screen_run_ended":
      logger.info(
        { screenRunId, visit, result, outcome: outcome.outcome },
        "Screen run result given",
      );
      return { screenRun: null, endedScreenRunId: screenRunId, nextTaskId: null };
    default:
      throw refusedResult(outcome, screenRunId, visit, logger);
  }
}

/** The error for a refused result, logged with only what the run itself holds: the caller's text stays out. */
function refusedResult(
  {
    outcome,
    ...refusal
  }: Exclude<ResultOutcome, { outcome: "visit_opened" | "screen_run_ended" | "change_planned" }>,
  screenRunId: string,
  visit: number,
  logger: Logger,
): ApplicationError {
  const found = outcome !== "screen_run_not_found" && { screenRunId, visit };
  logger.info({ ...found, ...refusal, outcome }, "Screen run result refused");
  switch (outcome) {
    case "screen_run_not_found":
      return new ApplicationError("NOT_FOUND", "There is no such screen run.");
    case "visit_not_open":
      return new ApplicationError("CONFLICT", "This page has already been answered.");
    case "save_limit_reached":
      return new ApplicationError(
        "UNAVAILABLE",
        "Too many saves are still going: try again shortly.",
      );
    case "visit_limit_reached":
    case "value_limit_reached":
      return new ApplicationError(
        "CONFLICT",
        "This screen run is too long: open the process again.",
      );
    case "result_not_offered":
      return new ApplicationError("INVALID_INPUT", "The step does not offer this result.", [
        { field: "result", code: "not_offered" },
      ]);
    case "value_missing":
      return new ApplicationError(
        "INVALID_INPUT",
        "The form has not loaded: try again once it shows.",
        [{ field: "stateJson", code: "missing_value" }],
      );
    case "value_refused":
      return new ApplicationError("INVALID_INPUT", "A value is not an id of its record type.", [
        { field: "stateJson", code: "invalid_value" },
      ]);
  }
}

/** Menu entries first, by position, then processes only their links open, each by id. */
function byMenuPosition(a: CheckedManualProcess, b: CheckedManualProcess): number {
  const position = (process: CheckedManualProcess) => process.menu?.position ?? Infinity;
  return position(a) - position(b) || idOf(a).localeCompare(idOf(b));
}

type ProcessShown = Pick<CheckedManualProcess, "moduleId" | "key" | "menu" | "layout">;

function idOf({ moduleId, key }: ProcessShown): string {
  return `${moduleId}/${key}`;
}

/** A stored run as people read it, from its stored definition, so it outlives its module. */
function storedRunOf(run: StoredManualRun): ManualProcessRun {
  const { trigger } = run.definition;
  const menu = trigger.kind === "manual" ? (trigger.menu ?? null) : null;
  const [moduleId, key] = splitProcessKey(run.processKey);
  const process = { moduleId, key, menu, layout: trigger.layout ?? "with_navigation" };
  const visits = run.visits.map(({ visit, stepKey, result, values }) => ({
    visit,
    stepKey,
    result,
    values,
  }));
  return { id: run.id, process: manualProcessOf(process), status: run.status, visits };
}

/** `<moduleId>/<key>` split at its last slash, as a module id may hold dots but a key no slash. */
function splitProcessKey(processKey: string): [string, string] {
  const slash = processKey.lastIndexOf("/");
  return [processKey.slice(0, slash), processKey.slice(slash + 1)];
}

function manualProcessOf(process: ProcessShown): ManualProcess {
  const { moduleId, key, menu, layout } = process;
  return { id: idOf(process), moduleId, key, menu, layout };
}

function signedInUserId(ctx: SecurityContext): string {
  return signedInUser(ctx).userId;
}

function signedInUser(ctx: SecurityContext): SignedInUser {
  if (!ctx.user) throw new ApplicationError("FORBIDDEN", "Only signed-in people open processes.");
  return ctx.user;
}

/**
 * The run's subject: null without a record, the record when the caller can read it, and undefined
 * when they cannot, it is missing or malformed, or the process takes no record.
 */
async function readableSubject(
  ctx: SecurityContext,
  process: CheckedManualProcess,
  recordId: string | null,
  recordTypes: () => RecordTypeRegistry,
): Promise<{ recordType: string; recordId: string } | null | undefined> {
  if (recordId === null) return null;
  const recordType = process.subjectRecordType as RecordType | null;
  if (!recordType) return undefined;
  try {
    const port = createRecordPortService(recordTypes());
    const [record] = await port.readRecordsByIds(ctx, recordType, [recordId], []);
    return record && { recordType, recordId: record.id };
  } catch (error) {
    // Without any read grant on the type, the record is as unknown as a missing one.
    if (error instanceof ApplicationError && error.code === "FORBIDDEN") return undefined;
    throw error;
  }
}
