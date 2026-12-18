import type { ReceiptReadResult } from "../receiptReading";
import type { ApprovalFinishedPayload, ApprovalRequestedPayload } from "./approvalEvents";

/**
 * Every event a module can publish, by type. Publishers add their events by
 * declaration merging, so no central list has to be edited.
 */
export interface DomainEvents {
  /** A feature asked for approval of a record; the approval process it names starts on it. */
  "approvals.approval_requested": ApprovalRequestedPayload;
  /** An approval ended, published before the commit of the change that ended it. */
  "approvals.approval_finished": ApprovalFinishedPayload;
  /** One receipt finished reading, or could not be read, after the job its caller queued. */
  "files.receipt_read": { attachmentId: string } & ReceiptReadResult;
}

export type EventType = keyof DomainEvents;

export type DomainEvent = {
  [Type in EventType]: { type: Type; payload: DomainEvents[Type] };
}[EventType];

/** An event with the id it got when it was published, which stays with it wherever it goes. */
export type PublishedEvent = DomainEvent & { id: string };

/** What a module does when an event happens, by event type. */
export type EventHandlers = {
  [Type in EventType]?: (payload: DomainEvents[Type]) => Promise<void>;
};
