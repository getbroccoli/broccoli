import type { Connection, PageArgs, Tx } from "../db";
import type { PermissionObject, RecordAction, SecurityContext, Subject } from "../security";
import type { HistoryAppend, HistoryLine, RecordType } from "./recordHistory";
import type {
  RecordAttachment,
  RecordAttachmentInput,
  RecordAttachmentUploadLink,
  RecordAttachmentUploadLinkInput,
} from "./recordAttachment";

/** How the caller may write a record: straight away, only by asking for approval, or not at all. */
export type WriteMode = "direct" | "request" | "refused";

/** Other modules read record history and check write modes through this: checked by default, trusted by name. */
export interface Records {
  /**
   * One record's history, newest first, one page at a time. Refuses with FORBIDDEN a caller who may
   * not read the record, or a record type nobody registered; an id that names no record reads as empty.
   */
  readHistory(
    ctx: SecurityContext,
    recordType: RecordType,
    recordId: string,
    args: PageArgs,
  ): Promise<Connection<HistoryLine>>;
  /**
   * The write mode of each subject's record for the caller, by subject; one reporting-line read for
   * them all. Out of the caller's scope for the action is refused; in scope, someone else's record
   * is written straight away and your own one is asked for, unless your grants reach everyone.
   */
  writeModes(
    ctx: SecurityContext,
    object: PermissionObject,
    action: RecordAction,
    subjects: readonly Subject[],
  ): Promise<Map<Subject, WriteMode>>;
  /**
   * Refuses with FORBIDDEN creating a record of the subject when it is refused, else says whether
   * it is created straight away or asked for.
   */
  requireCreate(
    ctx: SecurityContext,
    object: PermissionObject,
    subject: Subject,
  ): Promise<Exclude<WriteMode, "refused">>;
  /**
   * Stores custom field values on one record inside `tx`, checked: the caller's update grant must
   * reach the record and, through `requireWrite`, each field. Refuses a field the record type does
   * not serve as INVALID_INPUT and appends the history line of each change.
   */
  setFields(
    ctx: SecurityContext,
    tx: Tx,
    recordType: RecordType,
    recordId: string,
    values: Readonly<Record<string, unknown>>,
  ): Promise<void>;
  /**
   * Each of these records' attachments the caller may read, by canonical id; inaccessible records
   * are left out. One read for all of them.
   */
  listAttachments(
    ctx: SecurityContext,
    recordType: RecordType,
    recordIds: readonly string[],
  ): Promise<Map<string, RecordAttachment[]>>;
  /**
   * A one-time link the calling agent's shell uploads one file to one record with, for ten minutes,
   * when its person may change the record. Refuses a caller that is no connected agent.
   */
  attachmentUploadLink(
    ctx: SecurityContext,
    input: RecordAttachmentUploadLinkInput,
  ): Promise<RecordAttachmentUploadLink>;
  /** Runs as the system in `tx`: never from GraphQL resolvers, MCP tools or agent tools. */
  trusted(tx: Tx): TrustedRecords;
}

/** What `Records.trusted(tx)` offers, in the caller's transaction. */
export interface TrustedRecords {
  /**
   * Appends one history line per record, made by the author of `ctx`, and publishes one
   * `records.changed` per line; `ctx` only names the author, as the feature checked the write.
   * Returns the lines in the order of `append.records`.
   */
  appendHistory(ctx: SecurityContext, append: HistoryAppend): Promise<HistoryLine[]>;
  /**
   * Deletes every history line of one record type, without publishing; returns how many. Only a
   * deliberate reset calls it, such as leaving the demo, never an ordinary removal.
   */
  purgeHistory(recordType: RecordType): Promise<number>;
  /**
   * Adds a file to one of the module's records as `ctx`, without a rights check: the module
   * already checked the write, such as a demo part. It applies the file rules and keeps a history
   * line, as a person's add does.
   */
  addAttachment(ctx: SecurityContext, input: RecordAttachmentInput): Promise<RecordAttachment>;
  /**
   * Deletes these records' attachments and bytes, without adding history: a module deleting or
   * resetting its records calls it in the same transaction, so no orphan rows stay.
   */
  deleteAttachments(recordType: RecordType, recordIds: readonly string[]): Promise<void>;
}
