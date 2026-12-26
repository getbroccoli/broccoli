// What this module adds to core's shared registries.
import type { RecordChanged } from "./recordHistoryService";

/** The custom field values an action step sets on one record, by field id. */
export interface SetFieldsParams {
  recordType: string;
  recordId: string;
  values: Record<string, string | null>;
}

declare module "@getbroccoli/sdk/processes" {
  interface ProcessActions {
    "records.setFields": SetFieldsParams;
  }
}

/** What a queued receipt read carries: the attachment and the category names to offer the model. */
export interface ReceiptReadJob {
  attachmentId: string;
  categoryNames: string[];
}

declare module "@getbroccoli/sdk/jobs" {
  interface Jobs {
    "files.readReceipt": ReceiptReadJob;
    "records.deleteLeftoverAttachments": Record<never, never>;
  }
}

declare module "@getbroccoli/sdk/events" {
  interface DomainEvents {
    "records.changed": RecordChanged;
  }
}
