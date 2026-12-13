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
  /** Markdown describing the record to this reader; null when it has none. */
  descriptionMarkdown: string | null;
  /** The record's attachments, as a viewer who may not change it; null when its type has none. */
  attachments: { recordType: RecordType; recordId: string; canChange: false } | null;
  /** A link opening the record's own page; null when no single page opens it. */
  openPage: { label: string; path: string } | null;
}

/**
 * A task panel's approval subject; every field is null when the reader cannot read the record or it
 * is gone, so the task still shows its own header and request text.
 */
export type TaskApprovalSubject = TaskApprovalRecord | UnreadableTaskApproval;

/** What an approval shows when its subject is unreadable; the task's own fields stay as they are. */
export type UnreadableTaskApproval = {
  [Field in keyof TaskApprovalRecord]: null;
};

/** What an approval shows when its subject is unreadable. */
export const UNREADABLE_TASK_APPROVAL: UnreadableTaskApproval = {
  recordType: null,
  recordId: null,
  descriptionMarkdown: null,
  attachments: null,
  openPage: null,
};

/** The approval subject of each of a record type's records `ctx` may read, by record id. */
export type ReadTaskApprovalRecords = (
  ctx: SecurityContext,
  recordType: RecordType,
  ids: readonly string[],
) => Promise<Map<string, TaskApprovalRecord>>;
