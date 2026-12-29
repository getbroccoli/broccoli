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
      "approvals.approval_finished": ({
        runId,
        approvalProcessKey,
        recordType,
        recordId,
        outcome,
        endedWithoutOutcome,
        items,
      }) => {
        const approvedCount = items.filter(({ code }) => code === "approved").length;
        const rejectedCount = items.filter(({ code }) => code === "rejected").length;
        const logged = logger.info(
          {
            runId,
            approvalProcessKey,
            recordType,
            recordId,
            outcomeCode: outcome?.code ?? null,
            endedWithoutOutcome,
            approvedCount,
            rejectedCount,
            byEmployeeId: outcome?.byEmployeeId ?? null,
            onBehalf: outcome?.onBehalfOfEmployeeId != null,
          },
          "Approval finished",
        );
        if (endedWithoutOutcome !== "replaced") return Promise.resolve(logged);
        return Promise.resolve(
          logger.info(
            {
              runId,
              recordType,
              recordId,
              cause: "cancelled_because_request_was_replaced",
            },
            "Approval request replaced",
          ),
        );
      },
    },
  };
}
