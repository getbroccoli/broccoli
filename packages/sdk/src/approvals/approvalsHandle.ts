import type { Tx } from "../db";
import type { SecurityContext } from "../security";

/** The ready-made process that asks the manager of the person a request is about, or else the owner. */
export const MANAGER_APPROVAL = "manager_approval";

/** The ready-made process that asks the owner. */
export const OWNER_APPROVAL = "owner_approval";

/** A process a feature may name for an approval. */
export type ApprovalProcessKey = typeof MANAGER_APPROVAL | typeof OWNER_APPROVAL;

/** The record an approval is about, or one of its items. */
export interface ApprovalRecord {
  recordType: string;
  recordId: string;
}

/** One record a request asks to decide on its own, with its own outcome. */
export interface ApprovalRequestItem {
  record: ApprovalRecord;
}

/** Asking for approval of a record, and cancelling it: trusted only, as the feature checks its caller first. */
export interface Approvals {
  /** Runs as the system in `tx`: never from GraphQL resolvers, MCP tools or agent tools. */
  trusted(tx: Tx): TrustedApprovals;
}

/** What `Approvals.trusted(tx)` offers, in the caller's transaction; the feature hears how it ended. */
export interface TrustedApprovals {
  /**
   * Asks for approval of a record: publishes `approvals.approval_requested`; before the commit the
   * approval process starts one run, or the transaction fails.
   */
  requestApproval(request: ApprovalRequest): Promise<void>;
  /**
   * Cancels the record's approval run in progress and the approver's open task with the reason;
   * `ctx` only names who cancels. Before the commit the feature hears `approvals.approval_finished`
   * with `run_cancelled`, or `replaced` when `reason` is the reserved value `"replaced"`: then the
   * task closes with "Replaced by a newer request". Null when none is in progress.
   */
  cancelApproval(
    ctx: SecurityContext,
    cancellation: { record: ApprovalRequest["record"]; reason: string },
  ): Promise<{ runId: string } | null>;
  /**
   * Asks again, as `request` says, when the record's approval still waits on `fromEmployeeId`, or
   * its approver was deleted: the old task closes with `reason`, the approver is chosen afresh and
   * the feature hears `approvals.approval_finished` with `replaced`. False when it waits on someone
   * else or was decided, and nothing changes.
   */
  moveApproval(move: {
    fromEmployeeId: string;
    reason: string;
    request: ApprovalRequest;
  }): Promise<boolean>;
}

/** What a feature asks approval for: its record, who asks, and the words of the approver's task. */
export interface ApprovalRequest {
  approvalProcessKey: string;
  record: ApprovalRecord;
  requesterEmployeeId: string;
  title: string;
  /** The approver's own words, shown under the record's description; null when none. */
  description?: string | null;
  /** 1 to 100 distinct records to decide one by one; none for a single decision. */
  items?: readonly ApprovalRequestItem[];
  /** Whether rejecting an item needs its reason. */
  requireRejectReason?: boolean;
}
