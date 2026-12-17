import { invalidInput } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { TaskResult } from "@getbroccoli/sdk/tasks";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { acceptResult, refuseItemAnswers } from "../../tasks";
import { runItemRepository } from "../db";
import { approvalRequiresRejectReason } from "../domain";
import {
  historyReasonOf,
  normalizeComment,
  validateDecisionComment,
} from "./approvalDecisionHistory";
import { decideItems } from "./approvalDecisionItems";
import type { ApprovalDecisionDeps, ApprovalTaskDecision } from "./approvalDecisionService";
import type { LockedDecisionTarget } from "./approvalDecisionTarget";

export interface DecidedTarget extends LockedDecisionTarget {
  result: TaskResult;
  historyReason: string;
  outcomeCode: string;
  approvedCount: number;
  rejectedCount: number;
}

/** Works out the overall result, item rows and history line for a locked approval decision. */
export async function decideTarget(
  deps: ApprovalDecisionDeps,
  ctx: SecurityContext,
  tx: Tx,
  input: LockedDecisionTarget & { decision: ApprovalTaskDecision },
): Promise<DecidedTarget> {
  const { task, run, step, decision, forAssignee, actorEmployeeId } = input;
  const items = (await runItemRepository(tx).findItems([run.id])).get(run.id) ?? [];
  const comment = normalizeComment(decision.result?.comment);
  validateDecisionComment(forAssignee, comment);
  const counts =
    items.length > 0
      ? await decideItems({
          deps,
          ctx,
          tx,
          task,
          runId: run.id,
          stepKey: step.stepKey,
          items,
          actorEmployeeId,
          forAssignee,
          decision,
          requireRejectReason: approvalRequiresRejectReason(run.triggerEvent),
        })
      : decideSingle(task.resultForm, decision, comment);
  const deciderIsAssignee = actorEmployeeId === task.assigneeEmployeeId;
  const names = await readNamedPeople(deps, tx, input, deciderIsAssignee);
  return {
    ...input,
    result: { code: counts.code, comment },
    outcomeCode: counts.code,
    approvedCount: counts.approvedCount,
    rejectedCount: counts.rejectedCount,
    historyReason: historyReasonOf({
      hasItems: items.length > 0,
      code: counts.code,
      approvedCount: counts.approvedCount,
      total: items.length,
      comment,
      forAssignee,
      assigneeNote: step.assigneeNote,
      deciderFirstName: names?.get(actorEmployeeId)?.firstName ?? "someone",
      assigneeFirstName: names?.get(task.assigneeEmployeeId)?.firstName ?? "someone",
      deciderIsAssignee,
    }),
  };
}

/** The history line names people only when deciding for someone or as the sole requester. */
async function readNamedPeople(
  deps: ApprovalDecisionDeps,
  tx: Tx,
  { task, step, forAssignee, actorEmployeeId }: LockedDecisionTarget,
  deciderIsAssignee: boolean,
) {
  const named = forAssignee
    ? [actorEmployeeId, task.assigneeEmployeeId]
    : deciderIsAssignee && step.assigneeNote === "assignee_is_requester_because_no_other_approver"
      ? [actorEmployeeId]
      : [];
  return named.length > 0 ? await deps.people.readPeople(tx, [...new Set(named)]) : null;
}

function decideSingle(
  form: LockedDecisionTarget["task"]["resultForm"],
  { result }: ApprovalTaskDecision,
  comment: string | null,
): {
  code: string;
  approvedCount: number;
  rejectedCount: number;
} {
  refuseItemAnswers(result?.items);
  if (!form) throw invalidInput([{ field: "result", code: "not_asked" }]);
  const accepted = acceptResult(form, result?.code ? { code: result.code, comment } : null);
  if (!accepted) throw invalidInput([{ field: "result", code: "required" }]);
  return { code: accepted.code, approvedCount: 0, rejectedCount: 0 };
}
