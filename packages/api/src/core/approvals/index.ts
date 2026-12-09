import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import type { ApprovalService } from "./app";
import type { BuiltInModuleManifest } from "../moduleManifest";

// Public values.
export { APPROVAL_TRIGGERING_EVENTS, createApprovalService } from "./app";

// Public types.
export type { ApprovalService } from "./app";

/** Approvals: a feature asks, an approval process decides, and the feature hears how it ended. */
export function approvalsModule({
  logger,
  approvals,
}: Pick<ModuleDependencies, "logger"> & { approvals: ApprovalService }): BuiltInModuleManifest {
  return {
    name: "approvals",
    eventsBeforeCommit: approvals.followApprovals,
    events: {
      // Logged once the change commits, with identifiers only.
      "approvals.approval_requested": ({ approvalProcessKey, recordType, recordId }) =>
        Promise.resolve(
          logger.info({ approvalProcessKey, recordType, recordId }, "Approval requested"),
        ),
      "approvals.approval_finished": ({ outcome, ...finished }) =>
        Promise.resolve(
          logger.info({ ...finished, outcomeCode: outcome?.code ?? null }, "Approval finished"),
        ),
    },
  };
}
