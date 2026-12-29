import { ApplicationError, parseUuid } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { ApprovalDecisionOutcome } from "../../tasks";
import { processRepository, runStepRepository } from "../db";
import {
  approvalRequesterId,
  isApprovalDecideStep,
  type ProcessRun,
  type RunStep,
} from "../domain";
import { decideTarget } from "./approvalDecisionOutcome";
import type { ApprovalDecisionDeps, ApprovalTaskDecision } from "./approvalDecisionService";

/** Decides a built-in approval task in `tx`; null when the task is not one. */
export async function decideApprovalTask(
  deps: ApprovalDecisionDeps,
  ctx: SecurityContext,
  tx: Tx,
  decision: ApprovalTaskDecision,
): Promise<ApprovalDecisionOutcome | null> {
  if (decision.forAssignee) ctx.require("APPROVE_FOR_OTHERS");
  const target = await approvalTargetOf(tx, decision.taskId);
  if (!target) return null;
  const locked = await lockDecisionTarget(deps, ctx, tx, target, decision.forAssignee === true);
  await deps.tasks.requireAgentDecision(ctx, tx, {
    taskId: locked.task.id,
    decisionToken: decision.decisionToken,
  });
  const resolved = await decideTarget(deps, ctx, tx, { ...locked, decision });
  const change = await deps.tasks.completeDecision(ctx, tx, {
    task: locked.task,
    deciderEmployeeId: locked.actorEmployeeId,
    result: resolved.result,
    historyReason: resolved.historyReason,
  });
  if (locked.forAssignee && deps.notifyDecidedForAssignee) {
    await deps.notifyDecidedForAssignee(tx, {
      taskId: locked.task.id,
      assigneeEmployeeId: locked.task.assigneeEmployeeId,
      deciderEmployeeId: locked.actorEmployeeId,
    });
  }
  return {
    change,
    log: {
      taskId: locked.task.id,
      runId: locked.run.id,
      outcomeCode: resolved.outcomeCode,
      approvedCount: resolved.approvedCount,
      rejectedCount: resolved.rejectedCount,
      deciderEmployeeId: locked.actorEmployeeId,
      assigneeEmployeeId: locked.task.assigneeEmployeeId,
      forAssignee: locked.forAssignee,
      path: decision.path ?? "task_page",
    },
  };
}

async function approvalTargetOf(
  tx: Tx,
  rawTaskId: string,
): Promise<{ taskId: string; runId: string } | null> {
  const taskId = parseUuid(rawTaskId);
  if (!taskId) return null;
  const [step] = await runStepRepository(tx).findStepsByTaskIds([taskId]);
  if (!step) return null;
  const runRow = await processRepository(tx).findRun(step.runId);
  if (!runRow) return null;
  const [process] = await processRepository(tx).findProcessesByIds([runRow.processId]);
  return process && isApprovalDecideStep(process.key, process.builtIn, step.stepKey)
    ? { taskId, runId: step.runId }
    : null;
}

export interface LockedDecisionTarget {
  task: Awaited<ReturnType<ApprovalDecisionDeps["tasks"]["lockForDecision"]>>;
  run: ProcessRun;
  step: RunStep;
  actorEmployeeId: string;
  forAssignee: boolean;
}

async function lockDecisionTarget(
  deps: ApprovalDecisionDeps,
  ctx: SecurityContext,
  tx: Tx,
  target: { taskId: string; runId: string },
  forAssignee: boolean,
): Promise<LockedDecisionTarget> {
  if (forAssignee) ctx.require("APPROVE_FOR_OTHERS");
  const actorEmployeeId = ctx.user?.employeeId ?? null;
  if (!actorEmployeeId) throw forbidden("Only a person can decide this task.");
  const task = await deps.tasks.lockForDecision(ctx, tx, target.taskId, forAssignee);
  if (!forAssignee && task.assigneeEmployeeId !== actorEmployeeId) {
    throw forbidden("Only the person who holds this task can mark it done.");
  }
  task.refuseClosed();
  const run = await processRepository(tx).lockRun(target.runId);
  if (!run || run.status !== "in_progress") throw changedConflict();
  const step = run.steps.find(
    ({ taskId, status }) => taskId === target.taskId && status === "step_awaiting_task_completion",
  );
  if (!step) throw changedConflict();
  const requesterId = approvalRequesterId(run.triggerEvent) ?? task.askedByEmployeeId;
  const requesterActingAsAnother =
    requesterId === ctx.actor?.employeeId && requesterId !== actorEmployeeId;
  if (
    requesterId &&
    (requesterActingAsAnother || (forAssignee && requesterId === actorEmployeeId))
  ) {
    throw forbidden("You can't decide your own request.");
  }
  if (forAssignee && task.assigneeEmployeeId === actorEmployeeId) {
    throw forbidden("You already hold this task.");
  }
  return { task, run, step, actorEmployeeId, forAssignee };
}

function forbidden(message: string): ApplicationError {
  return new ApplicationError("FORBIDDEN", message);
}

function changedConflict(): ApplicationError {
  return new ApplicationError("CONFLICT", "This request changed. Reload and try again.");
}
