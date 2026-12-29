import type { Logger } from "@getbroccoli/sdk";
import type { Transact, Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type {
  ApproveTasksInput,
  ApproveTasksResult,
  ApprovalDecisionOutcome,
  MarkDoneInput,
  ReadTaskDecisionItems,
  TaskService,
} from "../../tasks";
import type { PeoplePort, ReadApprovalItemIds, ReadTaskApprovalRecords } from "../ports";
import { approveTasksOf } from "./approvalDecisionBulk";
import { readTaskDecisionItemsOf } from "./approvalDecisionReader";
import { decideApprovalTask } from "./approvalDecisionTarget";

/** A request to decide one built-in approval task. */
export interface ApprovalTaskDecision extends MarkDoneInput {
  taskId: string;
  /** Internal for bulk: approve every item of the task. */
  approveEveryItem?: boolean;
}

/** The one completion service for every approval decision path. */
export interface ApprovalDecisionService {
  /** Decides a built-in approval task in `tx`; null when the task is not one. */
  decide(
    ctx: SecurityContext,
    tx: Tx,
    decision: ApprovalTaskDecision,
  ): Promise<ApprovalDecisionOutcome | null>;
  /** Approves up to 50 open approval tasks, each in its own transaction. */
  approveTasks: (ctx: SecurityContext, input: ApproveTasksInput) => Promise<ApproveTasksResult>;
  /** Reads the live item rows of these tasks as `ctx` may see them, by task id. */
  readTaskDecisionItems: ReadTaskDecisionItems;
}

/** What the completion service reads and writes through. */
export interface ApprovalDecisionDeps {
  tasks: TaskService;
  people: PeoplePort;
  readApprovalItemIds: ReadApprovalItemIds;
  logger: Logger;
  notifyDecidedForAssignee?: (
    tx: Tx,
    decision: { taskId: string; assigneeEmployeeId: string; deciderEmployeeId: string },
  ) => Promise<void>;
}

export function createApprovalDecisionService(
  dependencies: ApprovalDecisionDeps & {
    transact: Transact;
    readTaskApprovalRecords: ReadTaskApprovalRecords;
  },
): ApprovalDecisionService {
  const { transact } = dependencies;
  const readTaskDecisionItems: ReadTaskDecisionItems = (ctx, taskIds, read) =>
    readTaskDecisionItemsOf(transact, ctx, taskIds, dependencies.readTaskApprovalRecords, read);
  return {
    decide: (ctx, tx, decision) => decideApprovalTask(dependencies, ctx, tx, decision),
    approveTasks: (ctx, input) =>
      approveTasksOf({ ...dependencies, readTaskDecisionItems }, transact, ctx, input),
    readTaskDecisionItems,
  };
}
