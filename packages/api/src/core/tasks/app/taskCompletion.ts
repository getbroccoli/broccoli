import { ApplicationError } from "@getbroccoli/sdk";
import { parseUuid } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import type { TaskResult } from "@getbroccoli/sdk/tasks";

import { createRecordHistoryService } from "../../records";
import { taskRepository } from "../db";
import { DIRECT_EDIT, type TaskCause } from "./createTasks";
import { redeemDecisionToken } from "./decisionTokens";
import { refuseItemAnswers, resultText, type Task } from "../domain";
import type { MarkDoneInput } from "./taskDecisionTypes";
import type { ReadOutcomeLabels, TaskChange } from "./taskService";

/** The assignee finishes the task in `tx`, with a result when it has a form, and appends the change. */
export async function markDoneIn(
  ctx: SecurityContext,
  tx: Tx,
  taskId: string,
  outcomeLabels: ReadOutcomeLabels,
  { result: resultInput = null, decisionToken = null }: MarkDoneInput = {},
): Promise<TaskChange> {
  const { task, employeeId } = await lockVisible(ctx, tx, taskId);
  refuseItemAnswers(resultInput?.items);
  // An agent decides only through a card a person pressed.
  if (ctx.agentConnection) {
    await redeemDecisionToken(tx, ctx, { taskId: task.id, token: decisionToken });
  }
  const result: TaskResult | null =
    resultInput === null
      ? null
      : { code: resultInput.code ?? "", comment: resultInput.comment ?? null };
  const saved = await taskRepository(tx).saveStatus(task.markDone(employeeId, new Date(), result));
  return {
    task: saved,
    historyLine: await appendStatusChange(ctx, tx, task, saved, { outcomeLabels }),
  };
}

/** The task, locked in `tx` so the first change wins, if the caller holds or asked for it. */
export async function lockVisible(
  ctx: SecurityContext,
  tx: Tx,
  taskId: string,
): Promise<{ task: Task; employeeId: string }> {
  const id = parseUuid(taskId);
  if (!id) throw notFound();
  const tasks = taskRepository(tx);
  // Only its participants take the lock, so others never wait on or hold up its changes.
  requireVisible(ctx, await tasks.findById(id));
  return requireVisible(ctx, await tasks.lockById(id));
}

/** Appends the status change to the task's history and publishes it. */
export async function appendStatusChange(
  ctx: SecurityContext,
  tx: Tx,
  before: Task,
  after: Task,
  {
    outcomeLabels,
    cause = DIRECT_EDIT,
    historyReason,
  }: { outcomeLabels: ReadOutcomeLabels; cause?: TaskCause; historyReason?: string },
) {
  tx.publish("tasks.task_status_changed", {
    taskId: after.id,
    from: before.status,
    to: after.status,
    byEmployeeId: ctx.user?.employeeId ?? null,
    result: after.result,
  });
  const [line] = await history.append(ctx, tx, {
    recordType: "task",
    operation: "UPDATED",
    cause,
    reason: historyReason ?? (await changeReason(tx, after, outcomeLabels)),
    records: [
      {
        recordId: after.id,
        changes: [{ field: "status", oldValue: before.status, newValue: after.status }],
      },
    ],
  });
  return line!;
}

/** The task and the caller's employee, if the caller holds or asked for it; else NOT_FOUND. */
export function requireVisible(
  ctx: SecurityContext,
  task: Task | null,
): { task: Task; employeeId: string } {
  const employeeId = ctx.user?.employeeId ?? null;
  if (task === null || employeeId === null || !task.isVisibleTo(employeeId)) {
    throw notFound();
  }
  return { task, employeeId };
}

export function notFound(): ApplicationError {
  return new ApplicationError("NOT_FOUND", "No task has this id.");
}

/** What the change was: a result as its run's outcome reads it, or why it was cancelled. */
async function changeReason(
  tx: Tx,
  after: Task,
  outcomeLabels: ReadOutcomeLabels,
): Promise<string | null> {
  if (!after.result) return after.cancelReason;
  return resultText(after.resultForm!, after.result, await outcomeLabels(tx, after.id));
}

const history = createRecordHistoryService();
