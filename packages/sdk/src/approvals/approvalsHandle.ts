import type { Tx } from "../db";
import type { SecurityContext } from "../security";

/** The ready-made process that asks the manager of the person a request is about, or else the owner. */
export const MANAGER_APPROVAL = "manager_approval";

/** The ready-made process that asks the owner. */
export const OWNER_APPROVAL = "owner_approval";

/** A process a feature may name for an approval. */
export type ApprovalProcessKey = typeof MANAGER_APPROVAL | typeof OWNER_APPROVAL;

/** Asking for approval of a record, and withdrawing it; the feature hears how it ended. */
export interface Approvals {
  /**
   * Asks for approval of a record, in the caller's transaction (the feature authorized it):
   * publishes `approvals.approval_requested`; before the commit the approval process starts one
   * run, or the transaction fails.
   */
  requestApproval(ctx: SecurityContext, tx: Tx, request: ApprovalRequest): Promise<void>;
  /**
   * Withdraws a record from its approval, in the caller's transaction (the feature authorized it):
   * cancels its run in progress and the approver's open task with the reason; before the commit the
   * feature hears `approvals.approval_finished` with `run_cancelled`. Null when none is in progress.
   */
  cancelApproval(
    ctx: SecurityContext,
    tx: Tx,
    withdrawal: { record: ApprovalRequest["record"]; reason: string },
  ): Promise<{ runId: string } | null>;
}

/** What a feature asks approval for: its record, who asks, and the words of the approver's task. */
export interface ApprovalRequest {
  approvalProcessKey: string;
  record: { recordType: string; recordId: string };
  requesterEmployeeId: string;
  title: string;
  description: string | null;
}
