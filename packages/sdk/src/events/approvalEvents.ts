/** What a feature hears when it asked for approval of a record, as approvals published it. */
export interface ApprovalRequestedPayload {
  approvalProcessKey: string;
  recordType: string;
  recordId: string;
  requesterEmployeeId: string;
  title: string;
  description: string | null;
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
  outcome: { code: string; comment: string | null; byEmployeeId: string | null } | null;
  endedWithoutOutcome: "run_cancelled" | "no_approver" | null;
}
