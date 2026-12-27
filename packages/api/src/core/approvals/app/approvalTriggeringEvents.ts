import { MANAGER_APPROVAL, OWNER_APPROVAL } from "@getbroccoli/sdk/approvals";
import type { DomainEvents } from "@getbroccoli/sdk/events";

import { FROM_EVENT } from "../../processes";

/** The request that starts an approval process, on the record it names; the composition gives it to processes. */
export const APPROVAL_TRIGGERING_EVENTS = {
  "approvals.approval_requested": {
    label: "An approval is requested",
    fields: [
      { name: "title", label: "What is asked" },
      {
        name: "approvalProcessKey",
        label: "Who approves",
        options: [
          { value: MANAGER_APPROVAL, label: "Their manager" },
          { value: OWNER_APPROVAL, label: "The workspace owner" },
        ],
      },
    ],
    recordType: FROM_EVENT,
    recordTypeField: "recordType",
    recordIds: ({ recordId }: DomainEvents["approvals.approval_requested"]) => [recordId],
    payloadFor: (payload: DomainEvents["approvals.approval_requested"]) => payload,
  },
};
