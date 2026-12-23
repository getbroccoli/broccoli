import { ApplicationError, parseUuid } from "@getbroccoli/sdk";
import type { Transact, Tx } from "@getbroccoli/sdk/db";
import { MAX_RESULT_COMMENT_LENGTH } from "@getbroccoli/sdk/tasks";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type {
  ApproveTasksInput,
  ApproveTasksResult,
  ApprovalDecisionOutcome,
  ReadTaskDecisionItems,
  Task,
} from "../../tasks";
import { normalizeComment } from "./approvalDecisionHistory";
import type { ApprovalDecisionDeps } from "./approvalDecisionService";
import { decideApprovalTask } from "./approvalDecisionTarget";

const MAX_BULK_TASKS = 50;
const HAS_WARNINGS = "Not approved: has warnings. Open it to decide.";
const BULK_CHANGED = "This request changed. Reload and try again.";

/** Approves up to 50 open approval tasks, each in its own transaction, reporting failures and the ones with warnings. */
export async function approveTasksOf(
  deps: ApprovalDecisionDeps & { readTaskDecisionItems: ReadTaskDecisionItems },
  transact: Transact,
  ctx: SecurityContext,
  input: ApproveTasksInput,
): Promise<ApproveTasksResult> {
  if (input.forAssignee) ctx.require("APPROVE_FOR_OTHERS");
  const validation = validateBulkInput(input);
  const employeeId = ctx.user?.employeeId;
  const decided: Task[] = [];
  const decidedIds: string[] = [];
  const failed: { taskId: string; message: string }[] = [];
  const items = await deps.readTaskDecisionItems(ctx, input.ids);
  for (const taskId of input.ids) {
    if (items.get(taskId)?.items.some(({ notes }) => notes.length > 0)) {
      deps.logger.info(
        { taskId, outcome: "skipped", code: "HAS_WARNINGS" },
        "Bulk approval request skipped",
      );
      failed.push({ taskId, message: HAS_WARNINGS });
      continue;
    }
    const result = await approveOne(deps, transact, ctx, taskId, validation);
    if ("failed" in result) {
      failed.push(result.failed);
      continue;
    }
    decidedIds.push(result.decided.id);
    if (employeeId && result.decided.isVisibleTo(employeeId)) decided.push(result.decided);
  }
  deps.logger.info(
    { requested: input.ids.length, decided: decidedIds.length, failed: failed.length },
    "Bulk approval finished",
  );
  return { decided, decidedIds, failed };
}

function validateBulkInput(input: ApproveTasksInput): {
  comment: string | null;
  forAssignee: boolean;
} {
  if (input.ids.length < 1 || input.ids.length > MAX_BULK_TASKS) {
    throw new ApplicationError("INVALID_INPUT", "Choose 1 to 50 approval tasks.", [
      { field: "ids", code: "out_of_range" },
    ]);
  }
  const ids = input.ids.map(parseUuid);
  if (ids.includes(null)) {
    throw new ApplicationError("INVALID_INPUT", "Choose valid task IDs.", [
      { field: "ids", code: "invalid" },
    ]);
  }
  if (new Set(ids).size !== input.ids.length) {
    throw new ApplicationError("INVALID_INPUT", "Choose each task once.", [
      { field: "ids", code: "duplicate" },
    ]);
  }
  const comment = normalizeComment(input.comment);
  const forAssignee = input.forAssignee === true;
  if (forAssignee && comment === null) {
    throw new ApplicationError("INVALID_INPUT", "Add a comment when deciding for someone.", [
      { field: "comment", code: "required" },
    ]);
  }
  if (comment !== null && comment.length > MAX_RESULT_COMMENT_LENGTH) {
    throw new ApplicationError(
      "INVALID_INPUT",
      `A comment has at most ${MAX_RESULT_COMMENT_LENGTH} characters.`,
      [{ field: "comment", code: "too_long" }],
    );
  }
  return { comment, forAssignee };
}

type ApproveOneResult = { decided: Task } | { failed: { taskId: string; message: string } };

async function approveOne(
  deps: ApprovalDecisionDeps,
  transact: Transact,
  ctx: SecurityContext,
  taskId: string,
  { comment, forAssignee }: { comment: string | null; forAssignee: boolean },
): Promise<ApproveOneResult> {
  try {
    const outcome = await transact((tx) =>
      decideInBulk(deps, ctx, tx, taskId, comment, forAssignee),
    );
    deps.logger.info(outcome.log, "Approval decided");
    deps.logger.info(
      { taskId: outcome.change.task.id, outcome: "decided", code: outcome.log.outcomeCode },
      "Bulk approval request decided",
    );
    return { decided: outcome.change.task };
  } catch (error) {
    const message = bulkFailureMessage(error);
    const code = error instanceof ApplicationError ? error.code : "INTERNAL";
    deps.logger.info({ taskId, outcome: "failed", code }, "Bulk approval request failed");
    if (!(error instanceof ApplicationError)) {
      deps.logger.error(
        { taskId, kind: (error as Error | undefined)?.name ?? "Error" },
        "Bulk approval request errored",
      );
    }
    return { failed: { taskId, message } };
  }
}

async function decideInBulk(
  deps: ApprovalDecisionDeps,
  ctx: SecurityContext,
  tx: Tx,
  taskId: string,
  comment: string | null,
  forAssignee: boolean,
): Promise<ApprovalDecisionOutcome> {
  const outcome = await decideApprovalTask(deps, ctx, tx, {
    taskId,
    result: { code: "approved", comment },
    forAssignee,
    path: "bulk",
    approveEveryItem: true,
  });
  if (!outcome) throw new ApplicationError("NOT_FOUND", "No task has this id.");
  return outcome;
}

function bulkFailureMessage(error: unknown): string {
  if (!(error instanceof ApplicationError)) return BULK_CHANGED;
  return error.code === "CONFLICT" || error.code === "NOT_FOUND" ? BULK_CHANGED : error.message;
}
