import { ApplicationError, type Logger, parseUuid } from "@broccoli/sdk";
import type { Tx } from "@broccoli/sdk/db";
import type { PublishedEvent } from "@broccoli/sdk/events";
import type { RecordTypeRegistry } from "@broccoli/sdk/records";
import type { SecurityContext } from "@broccoli/sdk/security";

import type { TaskService } from "../../tasks";
import {
  type CheckedManualProcess,
  type CheckedPageStep,
  currentPageState,
  eventAboutRecord,
  matchDeclaredEventStarts,
  openVisitOf,
  planResult,
  type ScreenRun,
  type ScreenRuns,
  type TriggeringEvents,
} from "../domain";
import type { StoredManualRun } from "../db";
import type { OpenedScreenRun, TaskPage, TaskPageMove, TaskPageResult } from "./manualProcessTypes";
import { readOwnTask } from "./pageTasks";
import { readableState } from "./readableSelections";
import type { ScreenRunStore, StoredChange } from "./screenRunStore";
import {
  countedSave,
  declaredAsStored,
  idOf,
  manualProcessOf,
  ownTaskId,
  rebuiltRun,
  type RefusedOutcome,
  refusedResult,
} from "./screenRunViews";

/** The pages module processes give people as tasks, and the events that start those processes. */
export interface PageTaskService {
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
}

/** What the manual process service shares with its page tasks. */
export interface PageTaskServiceDependencies {
  store: ScreenRunStore;
  tasks: TaskService;
  triggeringEvents: TriggeringEvents;
  /** The build's module processes by `<moduleId>/<key>`. */
  byId: ReadonlyMap<string, CheckedManualProcess>;
  canonicalId: (recordType: string, id: string) => string | null;
  pageOf: (step: CheckedPageStep, visit: number, state: unknown) => OpenedScreenRun["page"];
  recordTypes: () => RecordTypeRegistry;
  /** The open screen runs, which count a person's saves on their way. */
  screenRuns: ScreenRuns;
  logger: Logger;
  now: () => Date;
  newId: () => string;
}

export function createPageTaskService(dependencies: PageTaskServiceDependencies): PageTaskService {
  const { store, byId, pageOf, recordTypes, logger } = dependencies;
  const taskRun = (ctx: SecurityContext, taskId: string) => readTaskRun(dependencies, ctx, taskId);
  return {
    readTaskPage: async (ctx, taskId) => {
      const found = await taskRun(ctx, taskId);
      if (found.found !== "open") return null;
      const open = openVisitOf(found.run);
      const state = currentPageState(found.run);
      return {
        taskId,
        process: manualProcessOf(found.process),
        page: pageOf(
          open.step,
          open.number,
          await readableState(ctx, recordTypes(), found.run.steps, state),
        ),
      };
    },
    submitTaskPageResult: async (ctx, given) => {
      const found = await taskRun(ctx, given.taskId);
      return answerTaskPage(dependencies, ctx, found, given);
    },
    startRunsOnEvents: async (ctx, tx, events) => {
      ctx.requireSystem();
      const declared = [...byId.values()]
        .filter(({ eventTrigger }) => eventTrigger)
        .map((process) => ({ processId: idOf(process), trigger: process.eventTrigger! }));
      const { triggeringEvents, newId } = dependencies;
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
        const { moduleId, key: processKey } = process;
        const about = { eventId: event.id, recordType, recordId };
        logger.info({ moduleId, processKey, ...about, ...started }, "Event process run checked");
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
  };
}

/** A task's run: none for the caller, its page answered, or open with the run rebuilt for them. */
type TaskRun =
  | { found: "no_task" }
  | { found: "answered" }
  | { found: "changed"; stored: StoredManualRun }
  | { found: "open"; process: CheckedManualProcess; stored: StoredManualRun; run: ScreenRun };

/** The task's run as its assignee sees it, or why there is none. */
async function readTaskRun(
  { store, tasks, byId, now }: PageTaskServiceDependencies,
  ctx: SecurityContext,
  taskId: string,
): Promise<TaskRun> {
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
  if (!declaredAsStored(process, stored)) return { found: "changed", stored };
  const starter = { userId: ctx.user!.userId, employeeId: employeeId! };
  const run = rebuiltRun(process, stored, starter, now);
  return run ? { found: "open", process, stored, run } : { found: "no_task" };
}

/** Stores the assignee's result for the task's open page; the error for a task or visit not open. */
async function answerTaskPage(
  { store, screenRuns, canonicalId, logger, now }: PageTaskServiceDependencies,
  ctx: SecurityContext,
  found: TaskRun,
  { taskId, visit, result, state }: TaskPageResult,
): Promise<TaskPageMove> {
  if (found.found === "no_task") {
    logger.info({ outcome: "task_not_found" }, "Task page result refused");
    throw new ApplicationError("NOT_FOUND", "No task has this id.");
  }
  if (found.found === "changed") {
    const screenRunId = found.stored.id;
    logger.info(
      { taskId, screenRunId, visit, outcome: "process_changed" },
      "Task page result refused",
    );
    throw new ApplicationError("CONFLICT", "This process has changed since this page was given.");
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
  const logged = { taskId, screenRunId: stored.id, visit, result };
  let next: StoredChange["nextTask"];
  try {
    ({ nextTask: next } = await countedSave(screenRuns, ctx.user!.userId, () =>
      store.storeChange(ctx, process, change),
    ));
  } catch (error) {
    const outcome = error instanceof ApplicationError ? error.code : "failed";
    logger.info({ ...logged, outcome }, "Task page result refused");
    throw error;
  }
  logger.info({ ...logged, nextTaskId: next?.id }, "Task page result given");
  return { taskId, nextTaskId: ownTaskId(ctx, next) };
}
