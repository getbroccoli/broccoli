import { parseUuid } from "@getbroccoli/sdk";

import type { TriggerEvent } from "./eventTrigger";

/** One item of an approval request, as the trigger event carries it. */
export interface ApprovalTriggerItem {
  recordType: string;
  recordId: string;
}

/** The items of an approval request trigger, in request order; none for another event. */
export function approvalTriggerItems(trigger: TriggerEvent | null): ApprovalTriggerItem[] {
  if (!trigger || trigger.type !== "approvals.approval_requested") return [];
  const items = payloadOf(trigger).items;
  if (!Array.isArray(items)) return [];
  return items.flatMap((item) => {
    const { recordType, recordId } = (item ?? {}) as { recordType?: unknown; recordId?: unknown };
    return typeof recordType === "string" && typeof recordId === "string"
      ? [{ recordType, recordId }]
      : [];
  });
}

/** The employee who asked for the approval on the trigger event, or null. */
export function approvalRequesterId(trigger: TriggerEvent | null): string | null {
  const value = payloadOf(trigger).requesterEmployeeId;
  return typeof value === "string" ? parseUuid(value) : null;
}

/** Whether rejecting an item needs its reason, as the request asked. */
export function approvalRequiresRejectReason(trigger: TriggerEvent | null): boolean {
  return payloadOf(trigger).requireRejectReason === true;
}

function payloadOf(trigger: TriggerEvent | null): Record<string, unknown> {
  return (trigger?.payload ?? {}) as Record<string, unknown>;
}
