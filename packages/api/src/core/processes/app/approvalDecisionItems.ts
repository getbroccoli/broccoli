import { ApplicationError } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { RecordType } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { Task } from "../../tasks";
import { runItemRepository } from "../db";
import { overallOutcomeCode, parseItemDecisions, type ParsedItemDecision } from "../domain";
import type { ApprovalDecisionDeps, ApprovalTaskDecision } from "./approvalDecisionService";

/** Checks, reads live and stores the decision on every item of a run. */
export async function decideItems({
  deps,
  ctx,
  tx,
  task,
  runId,
  stepKey,
  items,
  actorEmployeeId,
  forAssignee,
  decision,
  requireRejectReason,
}: {
  deps: ApprovalDecisionDeps;
  ctx: SecurityContext;
  tx: Tx;
  task: Task;
  runId: string;
  stepKey: string;
  items: readonly { position: number; recordType: string; recordId: string }[];
  actorEmployeeId: string;
  forAssignee: boolean;
  decision: ApprovalTaskDecision;
  requireRejectReason: boolean;
}): Promise<{ code: string; approvedCount: number; rejectedCount: number }> {
  const parsed = parsedDecisionsOf(decision, items, requireRejectReason);
  const unreadable = await unreadableItemCount(ctx, tx, items, deps);
  if (unreadable > 0) {
    deps.logger.warn(
      { taskId: task.id, runId, unreadableCount: unreadable },
      "Approval items unreadable",
    );
    throw new ApplicationError(
      "FORBIDDEN",
      "You can't open every item, so you can't decide. Ask whoever sent this to withdraw it and send it again.",
    );
  }
  await storeItemResults(tx, { runId, stepKey, parsed, actorEmployeeId, task, forAssignee });
  return countsOf(parsed);
}

function parsedDecisionsOf(
  decision: ApprovalTaskDecision,
  items: readonly { position: number }[],
  requireRejectReason: boolean,
): ParsedItemDecision[] {
  return parseItemDecisions({
    positions: items.map(({ position }) => position),
    decisions: decision.approveEveryItem
      ? items.map(({ position }) => ({ position, code: "approved", comment: null }))
      : (decision.result?.items ?? []),
    requireRejectReason,
  });
}

async function unreadableItemCount(
  ctx: SecurityContext,
  tx: Tx,
  items: readonly { recordType: string; recordId: string }[],
  deps: ApprovalDecisionDeps,
): Promise<number> {
  const byType = Map.groupBy(items, ({ recordType }) => recordType);
  let unreadable = 0;
  for (const [recordType, ofType] of byType) {
    const found = await deps.readApprovalItemIds(
      ctx,
      tx,
      recordType as RecordType,
      ofType.map(({ recordId }) => recordId),
    );
    unreadable += ofType.filter(({ recordId }) => !found.has(recordId)).length;
  }
  return unreadable;
}

async function storeItemResults(
  tx: Tx,
  {
    runId,
    stepKey,
    parsed,
    actorEmployeeId,
    task,
    forAssignee,
  }: {
    runId: string;
    stepKey: string;
    parsed: readonly ParsedItemDecision[];
    actorEmployeeId: string;
    task: Task;
    forAssignee: boolean;
  },
): Promise<void> {
  await runItemRepository(tx).insertResults(
    parsed.map((item) => ({
      runId,
      stepKey,
      position: item.position,
      code: item.code,
      comment: item.comment,
      byEmployeeId: actorEmployeeId,
      onBehalfOfEmployeeId: forAssignee ? task.assigneeEmployeeId : null,
    })),
  );
}

function countsOf(parsed: readonly ParsedItemDecision[]): {
  code: string;
  approvedCount: number;
  rejectedCount: number;
} {
  const approvedCount = parsed.filter(({ code }) => code === "approved").length;
  return {
    code: overallOutcomeCode(parsed.map(({ code }) => code)),
    approvedCount,
    rejectedCount: parsed.length - approvedCount,
  };
}
