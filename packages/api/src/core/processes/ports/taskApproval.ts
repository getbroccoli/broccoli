import type { Tx } from "@getbroccoli/sdk/db";
import type { RecordType } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

/** The record the decide step of a built-in approval decides, as its owner stores it. */
export interface TaskApprovalSubjectKey {
  recordType: RecordType;
  recordId: string;
}

/**
 * A task's approval subject as this reader sees it: the description, the attachments and the link
 * to its own page. Only a record the reader may read gets one.
 */
export interface TaskApprovalRecord extends TaskApprovalSubjectKey {
  /** The record's title as the port reads it; null when it has none or the reader cannot open it. */
  title?: string | null;
  /** Markdown describing the record to this reader; null when it has none. */
  descriptionMarkdown: string | null;
  /** The record's attachments, as a viewer who may not change it; null when its type has none. */
  attachments: { recordType: RecordType; recordId: string; canChange: false } | null;
  /** A link opening the record's own page; null when no single page opens it. */
  openPage: { label: string; path: string } | null;
  /** Short notes for the approver. Empty when the type has none or this read is titles only. */
  notes?: readonly string[];
}

/**
 * How much of each record a read fills: the whole subject, an item row's title and page link, or
 * the title alone.
 */
export type TaskApprovalRecordView = "WHOLE_SUBJECT" | "ITEM_TITLE_AND_PAGE" | "TITLE_ONLY";

/** The approval subject of each of a record type's records `ctx` may read, by record id. */
export type ReadTaskApprovalRecords = (
  ctx: SecurityContext,
  recordType: RecordType,
  ids: readonly string[],
  view?: TaskApprovalRecordView,
) => Promise<Map<string, TaskApprovalRecord>>;

/** The existing approval items `ctx` may read while deciding in `tx`, with its reporting line read in `tx`. */
export type ReadApprovalItemIds = (
  ctx: SecurityContext,
  tx: Tx,
  recordType: RecordType,
  ids: readonly string[],
) => Promise<Set<string>>;
