/** What a feature hears when it asked for approval of a record, as approvals published it. */
export interface ApprovalRequestedPayload {
  approvalProcessKey: string;
  recordType: string;
  recordId: string;
  requesterEmployeeId: string;
  title: string;
  description: string | null;
  /** The records to decide one by one, in request order; empty without items. */
  items: ApprovalRequestedItem[];
  /** Whether rejecting an item needs its reason. */
  requireRejectReason: boolean;
}

/** One item on an approval request. */
export interface ApprovalRequestedItem {
  recordType: string;
  recordId: string;
}

/**
 * How an approval ended, published before the commit of the change that ended it: with its
 * outcome, or why there is none.
 */
export interface ApprovalFinishedPayload {
  approvalProcessKey: string;
  recordType: string;
  recordId: string;
  runId: string;
  outcome: ApprovalFinishedOutcome | null;
  /** Each item's result, in request order; empty without items or when there is no outcome. */
  items: ApprovalFinishedItem[];
  endedWithoutOutcome: "run_cancelled" | "no_approver" | "replaced" | null;
}

/** How an approval was decided, and who decided it for whom. */
export interface ApprovalFinishedOutcome {
  code: string;
  comment: string | null;
  byEmployeeId: string | null;
  /** The assignee the decision was made for; null when the assignee decided. */
  onBehalfOfEmployeeId: string | null;
}

/** One item's result on a finished approval; `comment` is present when the decider gave one. */
export interface ApprovalFinishedItem {
  recordType: string;
  recordId: string;
  code: "approved" | "rejected";
  comment?: string;
}
