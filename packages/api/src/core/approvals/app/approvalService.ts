import { ApplicationError, invalidInput, parseUuid } from "@getbroccoli/sdk";
import type { ApprovalRequest, ApprovalRequestItem, Approvals } from "@getbroccoli/sdk/approvals";
import type { BeforeCommitHandler, Tx } from "@getbroccoli/sdk/db";
import type { ApprovalRequestedItem, DomainEvents, PublishedEvent } from "@getbroccoli/sdk/events";

import type { ProcessService } from "../../processes";
import {
  APPROVAL_PROCESS_KEYS,
  APPROVAL_REPLACED_MESSAGE,
  APPROVAL_REPLACED_REASON,
  MAX_APPROVAL_ITEMS,
  MIN_APPROVAL_ITEMS,
} from "../domain";

/** Asking for approval of a record, and telling the feature how it ended. */
export interface ApprovalService extends Approvals {
  /**
   * Before the commit: fails the transaction when a request started no run, and turns each ended
   * approval run into `approvals.approval_finished`.
   */
  followApprovals: BeforeCommitHandler;
}

/** Why a request started no run, as the feature's caller reads it. */
const APPROVAL_NOT_STARTED =
  "The approval could not start: its process is off or this record already has an approval in progress.";

export function createApprovalService({
  processes,
  canonicalRecordId,
}: {
  processes: Pick<ProcessService, "cancelRunOfRecord">;
  /** The record id's canonical form for its type; null when it names no record. */
  canonicalRecordId: (recordType: string, recordId: string) => string | null;
}): ApprovalService {
  const requestApproval = (
    tx: Tx,
    { approvalProcessKey, record, requesterEmployeeId, ...words }: ApprovalRequest,
  ): Promise<void> => {
    if (!APPROVAL_PROCESS_KEYS.includes(approvalProcessKey)) {
      throw new ApplicationError("INVALID_INPUT", "No approval process has this key.", [
        { field: "approvalProcessKey", code: "unknown" },
      ]);
    }
    const title = words.title.trim();
    if (!title) throw invalidInput([{ field: "title", code: "required" }]);
    const requesterId = parseUuid(requesterEmployeeId);
    if (!requesterId) throw invalidInput([{ field: "requesterEmployeeId", code: "invalid" }]);
    const items = parseApprovalItems(words.items, canonicalRecordId);
    tx.publish("approvals.approval_requested", {
      approvalProcessKey,
      ...record,
      requesterEmployeeId: requesterId,
      title,
      description: words.description?.trim() || null,
      items,
      requireRejectReason: words.requireRejectReason === true,
    });
    return Promise.resolve();
  };
  return {
    trusted: (tx) => ({
      requestApproval: (request) => requestApproval(tx, request),

      async cancelApproval(ctx, { record, reason }) {
        const replaced = reason === APPROVAL_REPLACED_REASON;
        const run = await processes.cancelRunOfRecord(tx, {
          processKeys: APPROVAL_PROCESS_KEYS,
          ...record,
          reason: replaced ? APPROVAL_REPLACED_MESSAGE : reason,
          byEmployeeId: ctx.user?.employeeId ?? null,
          cause: replaced
            ? "cancelled_because_request_was_replaced"
            : "cancelled_because_record_was_withdrawn",
        });
        return run && { runId: run.id };
      },

      async moveApproval({ fromEmployeeId, reason, request }) {
        const run = await processes.cancelRunOfRecord(tx, {
          processKeys: APPROVAL_PROCESS_KEYS,
          ...request.record,
          reason,
          byEmployeeId: null,
          cause: "cancelled_because_request_was_replaced",
          onlyHeldByEmployeeId: fromEmployeeId,
        });
        if (run) await requestApproval(tx, request);
        return run !== null;
      },
    }),

    followApprovals(tx, events) {
      expectStarts(tx, events);
      refuseRequestsNotStarted(events);
      finishEndedApprovals(tx, events);
      return Promise.resolve();
    },
  };
}

/**
 * Asks the next round to check this round's requests: processes start their runs in this round,
 * whatever order the handlers run in, so their start events arrive with the check.
 */
function expectStarts(tx: Tx, events: readonly PublishedEvent[]): void {
  const eventIds = events.flatMap(({ id, type }) =>
    type === "approvals.approval_requested" ? [id] : [],
  );
  if (eventIds.length > 0) tx.publish("approvals.approval_start_expected", { eventIds });
}

function refuseRequestsNotStarted(events: readonly PublishedEvent[]): void {
  const started = new Set(
    events.flatMap((event) =>
      event.type === "processes.runs_started_on_event" &&
      APPROVAL_PROCESS_KEYS.includes(event.payload.processKey)
        ? event.payload.eventIds
        : [],
    ),
  );
  for (const event of events) {
    if (event.type !== "approvals.approval_start_expected") continue;
    if (event.payload.eventIds.some((id) => !started.has(id))) {
      throw new ApplicationError("CONFLICT", APPROVAL_NOT_STARTED);
    }
  }
}

function finishEndedApprovals(tx: Tx, events: readonly PublishedEvent[]): void {
  for (const event of events) {
    if (event.type !== "processes.run_ended") continue;
    if (!APPROVAL_PROCESS_KEYS.includes(event.payload.processKey)) continue;
    tx.publish("approvals.approval_finished", approvalFinished(event.payload));
  }
}

function approvalFinished({
  runId,
  processKey,
  recordType,
  recordId,
  status,
  outcome,
  items,
  cancelCause,
}: DomainEvents["processes.run_ended"]): DomainEvents["approvals.approval_finished"] {
  return {
    approvalProcessKey: processKey,
    recordType,
    recordId,
    runId,
    outcome: outcome
      ? {
          code: outcome.code,
          comment: outcome.comment,
          byEmployeeId: outcome.byEmployeeId,
          onBehalfOfEmployeeId: outcome.onBehalfOfEmployeeId,
        }
      : null,
    items: outcome
      ? items.map(({ recordType, recordId, code, comment }) => ({
          recordType,
          recordId,
          code,
          ...(comment ? { comment } : {}),
        }))
      : [],
    endedWithoutOutcome: outcome
      ? null
      : status === "cancelled"
        ? cancelCause === "cancelled_because_request_was_replaced"
          ? "replaced"
          : "run_cancelled"
        : "no_approver",
  };
}

/** Checks the request's items and gives their canonical record ids, in request order. */
function parseApprovalItems(
  items: readonly ApprovalRequestItem[] | undefined,
  canonicalRecordId: (recordType: string, recordId: string) => string | null,
): ApprovalRequestedItem[] {
  if (items === undefined) return [];
  // A module's caller is typed, but its value may still be anything at run time.
  const given: unknown = items;
  if (!Array.isArray(given)) {
    throw new ApplicationError("INVALID_INPUT", "An approval request's items must be a list.", [
      { field: "items", code: "invalid" },
    ]);
  }
  if (items.length < MIN_APPROVAL_ITEMS || items.length > MAX_APPROVAL_ITEMS) {
    throw new ApplicationError("INVALID_INPUT", "An approval request takes 1 to 100 items.", [
      { field: "items", code: "out_of_range" },
    ]);
  }
  const seen = new Set<string>();
  const parsed: ApprovalRequestedItem[] = [];
  for (const item of items) {
    const recordType = typeof item?.record?.recordType === "string" ? item.record.recordType : "";
    const recordId = typeof item?.record?.recordId === "string" ? item.record.recordId : "";
    const canonicalId = recordType && recordId ? canonicalRecordId(recordType, recordId) : null;
    if (!canonicalId) {
      throw new ApplicationError("INVALID_INPUT", "An item names no record.", [
        { field: "items", code: "unknown" },
      ]);
    }
    const key = `${recordType}\n${canonicalId}`;
    if (seen.has(key)) {
      throw new ApplicationError("INVALID_INPUT", "An approval request lists each item once.", [
        { field: "items", code: "duplicate" },
      ]);
    }
    seen.add(key);
    parsed.push({ recordType, recordId: canonicalId });
  }
  return parsed;
}
