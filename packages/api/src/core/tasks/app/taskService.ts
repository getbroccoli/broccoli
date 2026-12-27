import { parseUuid } from "@getbroccoli/sdk";
import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import type { TaskResult, Tasks } from "@getbroccoli/sdk/tasks";
import type { Connection, PageArgs } from "@getbroccoli/sdk/db";
import type { HistoryLine } from "@getbroccoli/sdk/records";

import { createRecordHistoryReaderService, createRecordHistoryService } from "../../records";
import { taskRepository } from "../db";
import { changeDueDates, type DueDateChange } from "./changeDueDates";
import { createTasks, DIRECT_EDIT, type NewTask, requireText, type TaskCause } from "./createTasks";
import {
  appendStatusChange,
  lockVisible,
  markDoneIn,
  notFound,
  requireVisible,
} from "./taskCompletion";
import { issueDecisionToken, requireAgentDecision } from "./decisionTokens";
import { groupMyTasks, type MyTasks, resolvedRecentlySince, type Task } from "../domain";
import { taskRecordType } from "./taskRecordType";
import type { DecideApprovalTask, MarkDoneInput } from "./taskDecisionTypes";

/**
 * Work asked of people: created by features, read and finished by the people who hold or asked
 * for it. Only they see a task; anyone else gets NOT_FOUND, so its existence does not leak.
 */
export interface TaskService extends Tasks {
  /** Trusted, for features and the demo fill: a new task to do in `tx`; the caller authorizes. */
  createTask(ctx: SecurityContext, tx: Tx, task: NewTask): Promise<Task>;
  /** Trusted, for processes: new tasks to do in `tx`, with one insert, returned in the same order. */
  createTasks(ctx: SecurityContext, tx: Tx, tasks: readonly NewTask[]): Promise<Task[]>;
  /** Trusted, for processes: the tasks among these ids, in `tx`; the caller authorizes. */
  readTasksInTransaction(tx: Tx, taskIds: readonly string[]): Promise<Task[]>;
  /**
   * Trusted, for processes: when each task's last change was written, by task id, in `tx`, in one
   * query; a task with no history is left out. A run's outcome shares that moment with the change
   * it causes, so its record's history tells that change from the run's earlier ones.
   */
  readLastChangeAt(tx: Tx, taskIds: readonly string[]): Promise<Map<string, Date>>;
  /** Trusted, for processes: cancels open tasks in `tx` with a reason their assignees read. */
  cancelInTransaction(
    ctx: SecurityContext,
    tx: Tx,
    input: { taskIds: readonly string[]; reason: string; cause: TaskCause },
  ): Promise<void>;
  /**
   * Trusted, for processes: moves open tasks' due dates in `tx`, each with a line in its history;
   * the caller authorizes.
   */
  changeDueDatesInTransaction(
    ctx: SecurityContext,
    tx: Tx,
    input: { changes: readonly DueDateChange[]; cause: TaskCause },
  ): Promise<void>;
  /** Trusted, for features: cancels the open tasks of one type on a record in `tx`, as `cancelInTransaction` does. */
  cancelOpenOnRecord(
    ctx: SecurityContext,
    tx: Tx,
    input: {
      type: string;
      record: { recordType: string; recordId: string };
      reason: string;
      cause: TaskCause;
    },
  ): Promise<void>;
  /**
   * Trusted, for processes: locks these tasks in id order until `tx` ends, before what a task's
   * change locks after it, such as its run.
   */
  lockInTransaction(tx: Tx, taskIds: readonly string[]): Promise<void>;
  /** The signed-in caller's tasks by where the ball is; all empty for a caller with no employee. */
  listMyTasks(ctx: SecurityContext): Promise<MyTasks>;
  /** A task the caller holds or asked for. */
  readTask(ctx: SecurityContext, taskId: string): Promise<Task>;
  /**
   * A one-time token for deciding this task on a card in the caller's connected agent: their own
   * open choice task; valid for an hour, for this connection only. Item tasks get a link only.
   */
  issueDecisionToken(
    ctx: SecurityContext,
    taskId: string,
  ): Promise<{ task: Task } & Awaited<ReturnType<typeof issueDecisionToken>>>;
  /** A task's history, newest first, for its assignee and the person who asked; others get FORBIDDEN. */
  readTaskHistory(
    ctx: SecurityContext,
    taskId: string,
    args: PageArgs,
  ): Promise<Connection<HistoryLine>>;
  /**
   * The assignee finishes a task to do, whatever created it, with a result when it has a form; a
   * feature follows from the task's status change before the commit, in the same transaction.
   */
  markDone(ctx: SecurityContext, taskId: string, input?: MarkDoneInput): Promise<TaskChange>;
  /**
   * Trusted, for the approval completion service: locks the task for a decision. The assignee path
   * checks the caller sees it as `markDone` does; deciding for locks any task by id.
   */
  lockForDecision(
    ctx: SecurityContext,
    tx: Tx,
    taskId: string,
    forAssignee: boolean,
  ): Promise<Task>;
  /**
   * Trusted, for the approval completion service: an agent needs write scope, and one that sends a
   * card's token uses it up in `tx`, before the result is checked; a person's call passes.
   */
  requireAgentDecision(
    ctx: SecurityContext,
    tx: Tx,
    input: { taskId: string; decisionToken?: string | null },
  ): Promise<void>;
  /**
   * Trusted, for the approval completion service: saves the locked task done as
   * `deciderEmployeeId`, with `result` and `historyReason`.
   */
  completeDecision(
    ctx: SecurityContext,
    tx: Tx,
    input: {
      task: Task;
      deciderEmployeeId: string;
      result: TaskResult;
      historyReason: string;
    },
  ): Promise<TaskChange>;
  /**
   * Trusted, for processes: Mark done in `tx`, as `markDone` checks it, locking the task first; the
   * feature's change in the same transaction follows.
   */
  markDoneInTransaction(
    ctx: SecurityContext,
    tx: Tx,
    taskId: string,
    input?: MarkDoneInput,
  ): Promise<TaskChange>;
  /** The person who asked deletes an open task; a feature's task has nobody who asked. */
  deleteTask(ctx: SecurityContext, taskId: string): Promise<{ deletedTaskId: string }>;
  /**
   * Trusted, for resets: locks every task until the transaction ends, before the employees whose
   * deletion takes their tasks, so a reset waits for a task change instead of deadlocking with it.
   */
  lockTasks(ctx: SecurityContext, tx: Tx): Promise<void>;
  /**
   * Back to a fresh workspace when setup or the demo goes back to its start, after the employees,
   * whose deletion took their tasks: forgets the tasks' history.
   */
  resetTasks(ctx: SecurityContext, tx: Tx): Promise<void>;
}

/** A task after a change, with the history line the change appended. */
export interface TaskChange {
  task: Task;
  historyLine: HistoryLine;
}

/**
 * Trusted, for tasks: what the process run behind a task calls each of its result codes, such as
 * "Rejected" for its Reject button, and so how the decision reads in its history and its email;
 * empty for a task whose step gives no outcome.
 */
export type ReadOutcomeLabels = (db: Orm | Tx, taskId: string) => Promise<Map<string, string>>;

export function createTaskService({
  orm,
  transact,
  logger,
  outcomeLabels,
  isRecordTypeComposed = () => true,
  decideApproval,
  readableRecords,
}: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  outcomeLabels: ReadOutcomeLabels;
  /** False for the record types of a module that is off, whose tasks wait until it is on again. */
  isRecordTypeComposed?: (recordType: string) => boolean;
  /** Decides approval tasks through processes; null lets plain tasks through. */
  decideApproval?: DecideApprovalTask;
  /** Which of these records of one type the caller may read. */
  readableRecords: (
    ctx: SecurityContext,
    recordType: string,
    ids: readonly string[],
  ) => Promise<(id: string) => boolean>;
}): TaskService {
  const historyReader = createRecordHistoryReaderService(orm, { task: taskRecordType(orm) });
  const cancelInTransaction: TaskService["cancelInTransaction"] = async (
    ctx,
    tx,
    { taskIds, reason, cause },
  ) => {
    const tasks = taskRepository(tx);
    for (const task of await tasks.lockByIds(taskIds)) {
      if (task.status === "done" || task.status === "cancelled") continue;
      const saved = await tasks.saveStatus(task.cancel(requireText(reason, "reason"), new Date()));
      await appendStatusChange(ctx, tx, task, saved, { outcomeLabels, cause });
    }
  };
  return {
    async createTask(ctx, tx, task) {
      const [created] = await createTasks(ctx, tx, [task]);
      return created!;
    },

    createTasks,

    readTasksInTransaction: (tx, taskIds) => taskRepository(tx).findByIds(taskIds),

    async readLastChangeAt(tx, taskIds) {
      const pages = await history.readPages(tx, "task", taskIds, { first: 1 });
      return new Map(
        [...pages].flatMap(([taskId, page]) => {
          const last = page.edges[0]?.node.occurredAt;
          return last ? [[taskId, last] as const] : [];
        }),
      );
    },

    cancelInTransaction,

    changeDueDatesInTransaction: changeDueDates,

    async cancelOpenOnRecord(ctx, tx, { type, record, reason, cause }) {
      const open = await taskRepository(tx).listOpenOnRecord(
        type,
        record.recordType,
        record.recordId,
      );
      await cancelInTransaction(ctx, tx, {
        taskIds: open.map((task) => task.id),
        reason,
        cause,
      });
    },

    async lockInTransaction(tx, taskIds) {
      await taskRepository(tx).lockByIds(taskIds);
    },

    async listMyTasks(ctx) {
      const employeeId = ctx.user?.employeeId ?? null;
      if (!employeeId) {
        return { needsYou: [], waitingOnOthers: [], resolvedRecently: [] };
      }
      const tasks = await taskRepository(orm).listForEmployee(
        employeeId,
        resolvedRecentlySince(new Date()),
      );
      const composed = tasks.filter(
        ({ record }) => !record || isRecordTypeComposed(record.recordType),
      );
      return groupMyTasks(composed, employeeId);
    },

    async readTask(ctx, taskId) {
      const id = parseUuid(taskId);
      return requireVisible(ctx, id ? await taskRepository(orm).findById(id) : null).task;
    },

    async listMyOpenTasksOnRecords(ctx, recordType, recordIds) {
      const employeeId = ctx.user?.employeeId ?? null;
      const byRecord = new Map<string, Task[]>();
      if (!employeeId) return byRecord;
      const open = await taskRepository(orm).listOpenAssignedOnRecords(
        employeeId,
        recordType,
        recordIds,
      );
      for (const task of open) {
        const recordId = task.record!.recordId;
        byRecord.set(recordId, [...(byRecord.get(recordId) ?? []), task]);
      }
      return byRecord;
    },

    async listOpenTaskHolders(ctx, recordType, recordIds) {
      const isReadable = await readableRecords(ctx, recordType, recordIds);
      const open = await taskRepository(orm).listOpenHoldersOnRecords(
        recordType,
        recordIds.filter(isReadable),
      );
      // The first asked wins, so a later task on the same record goes in before it.
      return new Map(open.toReversed().map(({ recordId, ...holder }) => [recordId, holder]));
    },

    readTaskHistory: (ctx, taskId, args) => historyReader.readHistory(ctx, "task", taskId, args),

    issueDecisionToken: (ctx, taskId) =>
      transact(async (tx) => {
        const visible = await lockVisible(ctx, tx, taskId);
        return { task: visible.task, ...(await issueDecisionToken(tx, ctx, visible)) };
      }),

    async markDone(ctx, taskId, input) {
      const outcome = await transact(async (tx) => {
        if (decideApproval) {
          const decided = await decideApproval(ctx, tx, { ...input, taskId });
          if (decided) return decided;
        }
        if (input?.forAssignee) throw notFound();
        return {
          change: await markDoneIn(ctx, tx, taskId, outcomeLabels, input),
          log: null,
        };
      });
      if (outcome.log) {
        logger.info(outcome.log, "Approval decided");
      } else {
        const done = outcome.change;
        logger.info(
          {
            taskId: done.task.id,
            type: done.task.type,
            resultCode: done.task.result?.code ?? null,
            agentConnectionId: ctx.agentConnection?.id ?? null,
          },
          "Task marked done",
        );
      }
      return outcome.change;
    },

    markDoneInTransaction: (ctx, tx, taskId, input) =>
      markDoneIn(ctx, tx, taskId, outcomeLabels, input),

    async lockForDecision(ctx, tx, taskId, forAssignee) {
      if (!forAssignee) return (await lockVisible(ctx, tx, taskId)).task;
      const id = parseUuid(taskId);
      if (!id) throw notFound();
      const task = await taskRepository(tx).lockById(id);
      if (!task) throw notFound();
      return task;
    },

    requireAgentDecision: (ctx, tx, decision) => requireAgentDecision(tx, ctx, decision),

    async completeDecision(ctx, tx, { task, deciderEmployeeId, result, historyReason }) {
      const saved = await taskRepository(tx).saveStatus(
        task.markDoneFor(deciderEmployeeId, new Date(), result),
      );
      return {
        task: saved,
        historyLine: await appendStatusChange(ctx, tx, task, saved, {
          outcomeLabels,
          historyReason,
        }),
      };
    },

    async deleteTask(ctx, taskId) {
      const deleted = await transact(async (tx) => {
        const { task, employeeId } = await lockVisible(ctx, tx, taskId);
        task.requireDeletableBy(employeeId);
        await taskRepository(tx).delete(task.id);
        await history.append(ctx, tx, {
          recordType: "task",
          operation: "DELETED",
          cause: DIRECT_EDIT,
          records: [
            {
              recordId: task.id,
              changes: [
                { field: "title", oldValue: task.title, newValue: null },
                { field: "status", oldValue: task.status, newValue: null },
              ],
            },
          ],
        });
        return task;
      });
      logger.info({ taskId: deleted.id, type: deleted.type }, "Task deleted");
      return { deletedTaskId: deleted.id };
    },

    async lockTasks(ctx, tx) {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      await taskRepository(tx).lockAll();
    },

    async resetTasks(ctx, tx) {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      await history.purge(tx, "task");
    },
  };
}

const history = createRecordHistoryService();
