import type { Logger } from "@getbroccoli/sdk";
import { type CalendarDate, dateInLondon } from "@getbroccoli/sdk/dates";
import { isUniqueViolation, type Orm, type Transact, type Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { processRepository, type StoredProcess } from "../db";
import type { TaskService } from "../../tasks";
import type { ProcessRun, ProcessRunFields } from "../domain";
import type { RunDeadlineService } from "./runDeadlineService";
import { lockRunWithOpenTasks, type RunLifecycleService } from "./runLifecycleService";
import type { DefinitionReader, RunStarter } from "./runStarter";

/** Broccoli's daily pass over processes. */
export interface DueRunService {
  /**
   * Starts the runs whose record date has come, and the steps whose start day has; reminds of
   * overdue tasks, and cancels runs in progress that can no longer run. One run per transaction, so
   * one failure stops no other.
   */
  startDueRuns(
    ctx: SecurityContext,
    today: CalendarDate,
  ): Promise<{ runsStarted: number; runsCancelled: number }>;
}

interface DueRunDependencies {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  tasks: TaskService;
  starter: RunStarter;
  lifecycle: RunLifecycleService;
  deadlines: Pick<RunDeadlineService, "remindOfOverdueTasks">;
  definitionOf: DefinitionReader;
}

export function createDueRunService(dependencies: DueRunDependencies): DueRunService {
  const { orm, transact, logger } = dependencies;
  return {
    async startDueRuns(ctx, today) {
      ctx.requireSystem();
      // Listed first: a run this pass starts is checked from the next pass on.
      const inProgress = await processRepository(orm).listRunsInProgress();
      let runsStarted = 0;
      for (const process of await processRepository(orm).listProcesses()) {
        if (!process.turnedOnAt) continue;
        try {
          runsStarted += await startDueRunsOf(dependencies, process, process.turnedOnAt, today);
        } catch (error) {
          // Such as a process whose action belongs to a module that is off: the others still run.
          logger.error(
            { processId: process.id, kind: errorKind(error) },
            "Process due runs failed",
          );
        }
      }
      let runsCancelled = 0;
      for (const run of inProgress) {
        try {
          const checked = await transact((tx) => checkRun(dependencies, tx, run.id, today));
          if (checked === LEFT_FOR_NEXT_PASS) {
            logger.info({ runId: run.id }, "Process run check left for the next pass");
          }
          if (checked === LEFT_FOR_NEXT_PASS || checked?.status !== "cancelled") continue;
          runsCancelled += 1;
          logger.info({ runId: run.id, cancelCause: checked.cancelCause }, "Process run cancelled");
        } catch (error) {
          logger.error({ runId: run.id, kind: errorKind(error) }, "Process run check failed");
        }
      }
      return { runsStarted, runsCancelled };
    },
  };
}

/** Starts the process's runs whose record date has come: how many started. */
async function startDueRunsOf(
  dependencies: DueRunDependencies,
  process: StoredProcess,
  turnedOnAt: Date,
  today: CalendarDate,
): Promise<number> {
  const { orm, transact, starter, definitionOf } = dependencies;
  const { trigger } = definitionOf(process.activeVersion);
  if (trigger.kind !== "on_record_date") return 0;
  const turnedOnDay = dateInLondon(turnedOnAt);
  const due = await transact((tx) => starter.findDue(tx, trigger, { today, turnedOnDay }));
  const withRuns = await processRepository(orm).findRecordsWithRuns(
    process.id,
    trigger.recordType,
    due.map(({ recordId }) => recordId),
  );
  let started = 0;
  for (const { recordId } of due) {
    if (!withRuns.has(recordId) && (await startOne(dependencies, process, recordId, today)))
      started += 1;
  }
  return started;
}

/**
 * Cancels the run if it can no longer run; else reminds of its overdue tasks, then starts its steps
 * whose start day has come, so no task is given and called overdue at once. Takes its open tasks
 * before the run, as a task's change does. The run this pass cancelled or left running; null when it
 * ended or went since the list, such as by a withdrawal; `LEFT_FOR_NEXT_PASS` when its open tasks
 * changed meanwhile.
 */
async function checkRun(
  { tasks, lifecycle, deadlines }: DueRunDependencies,
  tx: Tx,
  runId: string,
  today: CalendarDate,
): Promise<ProcessRun | typeof LEFT_FOR_NEXT_PASS | null> {
  const { run, tasksChanged } = await lockRunWithOpenTasks(tasks, tx, runId);
  if (run?.status !== "in_progress") return null;
  if (tasksChanged) return LEFT_FOR_NEXT_PASS;
  const checked = await lifecycle.cancelIfCannotRun(tx, run);
  await deadlines.remindOfOverdueTasks(tx, checked, today);
  return lifecycle.startStepsDueBy(tx, checked, today);
}

/** Starts one record's run in its own transaction; logs a failure instead of throwing. */
async function startOne(
  dependencies: DueRunDependencies,
  process: StoredProcess,
  recordId: string,
  today: CalendarDate,
): Promise<ProcessRunFields | null> {
  const { transact, logger } = dependencies;
  try {
    const run = await transact((tx) =>
      startIfStillDue(dependencies, tx, { processId: process.id, recordId, today }),
    );
    if (run) {
      logger.info(
        { runId: run.id, processKey: process.key, startCause: run.startCause },
        "Process run started",
      );
    }
    return run;
  } catch (error) {
    const reason = isUniqueViolation(error, "process_runs_start_key_unique")
      ? "already_started"
      : errorKind(error);
    logger.error({ processKey: process.key, recordId, reason }, "Process run not started");
    return null;
  }
}

/**
 * Starts the record's run once the process is locked, if the process is still on and the record is
 * still due and without a run: either may have changed since the pass looked.
 */
async function startIfStillDue(
  { starter, definitionOf }: DueRunDependencies,
  tx: Tx,
  { processId, recordId, today }: { processId: string; recordId: string; today: CalendarDate },
): Promise<ProcessRunFields | null> {
  const processes = processRepository(tx);
  await processes.lockProcess(processId);
  const [process] = await processes.findProcessesByIds([processId]);
  if (!process?.turnedOnAt) return null;
  const definition = definitionOf(process.activeVersion);
  const { trigger } = definition;
  if (trigger.kind !== "on_record_date") return null;
  const [stillDue] = await starter.findDue(
    tx,
    trigger,
    { today, turnedOnDay: dateInLondon(process.turnedOnAt) },
    // Held, so the assignees its run reads match the date that started it.
    [recordId],
  );
  const subjects = await starter.readRecordSubjects(tx, trigger.recordType, [recordId]);
  const hasRun =
    (await processes.findRecordsWithRuns(processId, trigger.recordType, [recordId])).size > 0;
  if (!stillDue || !subjects.has(recordId) || hasRun) return null;
  const { triggerDate } = stillDue;
  const [run] = await starter.startMany(tx, [
    {
      process,
      definition,
      record: { recordType: trigger.recordType, recordId },
      subject: subjects.get(recordId)!,
      startCause: "started_on_record_date",
      startedByEmployeeId: null,
      triggerDate,
      triggerEvent: null,
      startKey: `on_record_date:${trigger.recordType}:${recordId}:${triggerDate}`,
      startDay: today,
    },
  ]);
  return run!;
}

function errorKind(error: unknown): string | undefined {
  return (error as Error | undefined)?.constructor?.name;
}

/** A run whose open tasks changed between the read and the locks: the next pass checks it. */
const LEFT_FOR_NEXT_PASS = "left_for_next_pass";
