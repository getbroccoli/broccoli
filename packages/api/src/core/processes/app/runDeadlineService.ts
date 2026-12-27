import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { Orm, Transact, Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { Task, TaskService } from "../../tasks";
import { processVersionRepository, runStepRepository } from "../db";
import {
  dateOfStepDay,
  type ProcessRun,
  readStoredDefinition,
  type TaskStep,
  taskStepsOf,
} from "../domain";
import type { PeoplePort, WorkingCalendarsPort } from "../ports";
import { readStepDayAnchors } from "./readStepDayAnchors";
import { lockRunWithOpenTasks } from "./runLifecycleService";
import type { RunReader } from "./runReader";
import type { DefinitionReader, ProcessRecordTypes } from "./runStarter";
import { readSubject, type StepStarter } from "./stepStarter";

/**
 * The due dates of a run's open tasks: moved, once an admin confirms, after the record date they
 * count from changed; and the assignee reminded once one has passed.
 */
export interface RunDeadlineService {
  /** The open tasks whose due date no longer matches the dates their steps count from. */
  readDeadlineChanges(ctx: SecurityContext, runId: string): Promise<DeadlineChange[]>;
  /**
   * Moves the due dates as previewed; CONFLICT when they changed since. Done steps stay as they
   * are, and a step that has not started follows the record's date by itself.
   */
  changeDeadlines(
    ctx: SecurityContext,
    runId: string,
    previewed: readonly PreviewedDeadline[],
  ): Promise<DeadlineChange[]>;
  /** Trusted, for the daily pass, under the run's lock: reminds of each overdue task once. */
  remindOfOverdueTasks(tx: Tx, run: ProcessRun, today: CalendarDate): Promise<void>;
}

/** A task's new due date as the admin saw it, to refuse one that has changed since. */
export interface PreviewedDeadline {
  taskId: string;
  to: string | null;
}

/** An open task whose due date moves. */
export interface DeadlineChange {
  taskId: string;
  stepKey: string;
  title: string;
  assigneeEmployeeId: string;
  from: CalendarDate | null;
  to: CalendarDate | null;
}

/** Queues the assignee's email that their task is overdue. */
export type NotifyOverdueAssignee = (
  tx: Tx,
  task: { taskId: string; assigneeEmployeeId: string; dueDate: CalendarDate },
) => Promise<void>;

export interface RunDeadlineDependencies {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  tasks: TaskService;
  people: PeoplePort;
  recordTypes: ProcessRecordTypes;
  workingCalendars: WorkingCalendarsPort;
  definitionOf: DefinitionReader;
  reader: RunReader;
  steps: StepStarter;
  notifyOverdueAssignee?: NotifyOverdueAssignee;
}

export function createRunDeadlineService(
  dependencies: RunDeadlineDependencies,
): RunDeadlineService {
  const { orm, transact, logger, tasks, reader, notifyOverdueAssignee } = dependencies;
  return {
    async readDeadlineChanges(ctx, runId) {
      ctx.require("MANAGE_WORKSPACE");
      const { id } = await reader.requireRun(orm, runId);
      return transact(async (tx) => {
        const { run } = await lockRunWithOpenTasks(tasks, tx, id);
        return run ? deadlineChangesOf(dependencies, tx, run) : [];
      });
    },

    async changeDeadlines(ctx, runId, previewed) {
      ctx.require("MANAGE_WORKSPACE");
      const { id } = await reader.requireRun(orm, runId);
      const changes = await transact(async (tx) => {
        const { run, tasksChanged } = await lockRunWithOpenTasks(tasks, tx, id);
        const current = run && !tasksChanged ? await deadlineChangesOf(dependencies, tx, run) : [];
        if (!isSameChange(previewed, current)) {
          throw new ApplicationError("CONFLICT", "These due dates changed meanwhile. Look again.");
        }
        await tasks.changeDueDatesInTransaction(ctx, tx, {
          changes: current.map(({ taskId, to }) => ({ taskId, dueDate: to })),
          cause: { kind: "PROCESS_RUN", ref: id },
        });
        await runStepRepository(tx).forgetOverdueReminders(current.map(({ taskId }) => taskId));
        return current;
      });
      logger.info({ runId: id, changed: changes.length }, "Process run due dates changed");
      return changes;
    },

    async remindOfOverdueTasks(tx, run, today) {
      if (!notifyOverdueAssignee || run.status !== "in_progress") return;
      const reminded = await readStepsReminding(tx, run);
      const taskIds = run.steps.flatMap(({ stepKey, status, taskId }) =>
        taskId && status === "step_awaiting_task_completion" && reminded.has(stepKey)
          ? [taskId]
          : [],
      );
      if (taskIds.length === 0) return;
      const overdue = (await tasks.readTasksInTransaction(tx, taskIds)).filter(
        ({ status, dueDate }) => status === "to_do" && dueDate !== null && dueDate < today,
      );
      const claimed = await runStepRepository(tx).claimOverdueReminders(
        overdue.map(({ id }) => id),
        new Date(),
      );
      for (const { id: taskId, assigneeEmployeeId, dueDate } of overdue) {
        if (!claimed.has(taskId)) continue;
        await notifyOverdueAssignee(tx, { taskId, assigneeEmployeeId, dueDate: dueDate! });
      }
    },
  };
}

async function deadlineChangesOf(
  { tasks, people, recordTypes, workingCalendars, definitionOf, steps }: RunDeadlineDependencies,
  tx: Tx,
  run: ProcessRun,
): Promise<DeadlineChange[]> {
  if (run.status !== "in_progress") return [];
  const [version] = await processVersionRepository(tx).findVersions([run.processVersionId]);
  const definition = definitionOf(version!);
  const [anchors] = await readStepDayAnchors({ recordTypes, workingCalendars }, tx, [
    {
      definition,
      subject: await readSubject(people, tx, run),
      record: { recordType: run.recordType, recordId: run.recordId },
      startDay: run.startDay,
      today: run.startDay,
    },
  ]);
  const wordings = await steps.stepWordings(tx, run);
  const taskOf = new Map(
    (await tasks.readTasksInTransaction(tx, run.openTaskIds())).map((task) => [task.id, task]),
  );
  return definition.steps.flatMap((step) => {
    const row = run.steps.find(({ stepKey }) => stepKey === step.key);
    const task = row?.taskId ? taskOf.get(row.taskId) : undefined;
    if (step.kind !== "task" || !task || !countsFromRecordDate(step)) return [];
    const to = dateOfStepDay(step.task.due, anchors!);
    // A record that lost its date keeps the due date people already work to.
    if (to === null || to === task.dueDate) return [];
    return [changeOf(task, step.key, wordings.get(step.key)!.title, to)];
  });
}

function countsFromRecordDate(step: TaskStep): boolean {
  return typeof step.task.due.from === "object";
}

function changeOf(task: Task, stepKey: string, title: string, to: CalendarDate): DeadlineChange {
  const { id, assigneeEmployeeId, dueDate } = task;
  return { taskId: id, stepKey, title, assigneeEmployeeId, from: dueDate, to };
}

function isSameChange(
  previewed: readonly PreviewedDeadline[],
  current: readonly DeadlineChange[],
): boolean {
  const toOf = new Map(previewed.map(({ taskId, to }) => [taskId, to]));
  return toOf.size === current.length && current.every(({ taskId, to }) => toOf.get(taskId) === to);
}

/** The keys of the steps whose assignee is reminded once their task is overdue. */
async function readStepsReminding(tx: Tx, run: ProcessRun): Promise<Set<string>> {
  const [version] = await processVersionRepository(tx).findVersions([run.processVersionId]);
  const { steps } = readStoredDefinition(version!.schemaVersion, version!.definition);
  return new Set(
    taskStepsOf(steps).flatMap(({ key, task }) => (task.remindWhenOverdue ? [key] : [])),
  );
}
