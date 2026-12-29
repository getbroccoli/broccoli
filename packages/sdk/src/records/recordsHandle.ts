import type { Connection, PageArgs, Tx } from "../db";
import type {
  PermissionObject,
  RecordAction,
  RecordValue,
  SecurityContext,
  Subject,
} from "../security";
import type { Label } from "./label";
import type { CreatedRecord, PortRecord } from "./recordTypeRegistration";
import type { HistoryAppend, HistoryLine, RecordType } from "./recordHistory";
import type {
  RecordAttachment,
  RecordAttachmentInput,
  RecordAttachmentUploadLink,
  RecordAttachmentUploadLinkInput,
} from "./recordAttachment";

/** One plain field of a module record to save, as its value arrives from a page. */
export interface RecordFieldSave {
  recordType: RecordType;
  recordId: string;
  field: string;
  value: unknown;
}

/** Several plain fields of one module record to save, by field name. */
export interface RecordFieldsSave {
  recordType: RecordType;
  recordId: string;
  values: Readonly<Record<string, unknown>>;
}

/** One module record to create, with its values by field name. */
export interface RecordCreation {
  recordType: RecordType;
  values: Readonly<Record<string, unknown>>;
}

/** One module record to delete. */
export interface RecordDelete {
  recordType: RecordType;
  recordId: string;
}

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
   * The records among these ids the caller may read, keyed as each id was given, through the type's
   * registered port, so with its formula fields filled. Malformed ids are left out; more than 1,000
   * ids are refused. A type nobody registered with a port reads as empty.
   */
  read(
    ctx: SecurityContext,
    recordType: RecordType,
    ids: readonly string[],
  ): Promise<Map<string, PortRecord>>;
  /**
   * Markdown describing each record among these ids the caller may read, by canonical id, at most
   * 2,000 characters; a type without a port or read grant, and a record it does not find, read as
   * empty. A type's own `describe` answers first; core describes the rest from its fields.
   */
  describe(
    ctx: SecurityContext,
    recordType: RecordType,
    ids: readonly string[],
  ): Promise<Map<string, string>>;
  /**
   * The write mode of each subject's record for the caller, by subject; one reporting-line read for
   * them all. Out of the caller's scope for the action is refused; in scope, someone else's record
   * is written straight away and your own one is asked for, unless your grants reach everyone.
   * For a type with a property, pass its stored `RecordValue`, or its server-selected initial
   * value for creation. Use an unnamed value for NULL or unregistered data.
   */
  writeModes(
    ctx: SecurityContext,
    object: PermissionObject,
    action: RecordAction,
    subjects: readonly Subject[],
    record?: RecordValue,
  ): Promise<Map<Subject, WriteMode>>;
  /**
   * Refuses with FORBIDDEN creating a record of the subject when it is refused, else says whether
   * it is created straight away or asked for. Pass the server-selected initial `RecordValue` for
   * a type with a property.
   */
  requireCreate(
    ctx: SecurityContext,
    object: PermissionObject,
    subject: Subject,
    record?: RecordValue,
  ): Promise<Exclude<WriteMode, "refused">>;
  /**
   * Creates one record of a type with `create` inside `tx`, checked: the caller's create grant must
   * reach the stored record. Refuses with INVALID_INPUT, naming each field, a value its kind or
   * limits refuse, a blank required field and a value another record has. Writes the row and one
   * CREATED history line, then calls the type's `created`. A refusal leaves no record behind.
   */
  create(ctx: SecurityContext, tx: Tx, record: RecordCreation): Promise<CreatedRecord>;
  /**
   * Saves one of a module record's plain fields inside `tx`, checked against the type's
   * `editableFields` and `editableIds` or its grants. Refuses with INVALID_INPUT a field it does not
   * belong to, a value its kind or limits refuse, a record the caller may not change, and a field the type
   * hides from them; an unchanged value writes nothing. Writes the column, one UPDATED history line with EDITED_DIRECTLY, and calls the
   * type's `fieldSaved` in the same transaction.
   */
  saveField(ctx: SecurityContext, tx: Tx, change: RecordFieldSave): Promise<void>;
  /**
   * Saves several plain fields of one module record at once, as `saveField` does: one row update and
   * one UPDATED history line for all of them, then `fieldSaved` once per changed field.
   */
  saveFields(ctx: SecurityContext, tx: Tx, change: RecordFieldsSave): Promise<void>;
  /**
   * Deletes one module record inside `tx`. When `readableIds` is registered, `deletableIds`
   * must include the id. Omitting `deletableIds` denies deletion. Otherwise the delete grant
   * must cover the record's subject. Missing storage gives INVALID_INPUT. A missing or
   * unauthorized record, or an agent without write scope, gives FORBIDDEN.
   * Removes attachments and label links, keeps history, and appends one DELETED line with `records.changed`.
   */
  delete(ctx: SecurityContext, tx: Tx, target: RecordDelete): Promise<void>;
  /**
   * The caller's context with every record check reading the reporting line through `tx`, for
   * checks after locking a record in that transaction: read, delete, write and the SQL reach a
   * list builds. While acting as someone, each check also refuses an actor who may no longer act
   * as that employee. A context that cannot be bound comes back unchanged.
   */
  securityForWrite(ctx: SecurityContext, tx: Tx): SecurityContext;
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
   * The custom fields the caller may read on each of these records, by record id, then field id,
   * such as `{ "expenses.supplierCode": "BEN01" }`. An empty field is null; a field the caller may
   * not read, and a record they may not, is left out.
   */
  readCustomFields(
    ctx: SecurityContext,
    recordType: RecordType,
    recordIds: readonly string[],
  ): Promise<Map<string, Readonly<Record<string, unknown>>>>;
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
   * By canonical id, the other records of this type with a file byte-identical to one of this
   * record's. The caller has to be able to see both files; a record without a match is left out.
   */
  findSameFiles(
    ctx: SecurityContext,
    recordType: RecordType,
    recordIds: readonly string[],
  ): Promise<Map<string, string[]>>;
  /**
   * A one-time link the calling agent's shell uploads one file to one record with, for ten minutes,
   * when its person may change the record. Refuses a caller that is no connected agent.
   */
  attachmentUploadLink(
    ctx: SecurityContext,
    input: RecordAttachmentUploadLinkInput,
  ): Promise<RecordAttachmentUploadLink>;
  /** The labels, including archived ones, of each readable record, by canonical id. */
  listLabels(
    ctx: SecurityContext,
    recordType: RecordType,
    recordIds: readonly string[],
  ): Promise<Map<string, Label[]>>;
  /**
   * Checks the caller's access to a committed record, then replaces its complete set of labels.
   * Pass every label to keep, including archived ones.
   */
  setLabels(
    ctx: SecurityContext,
    recordType: RecordType,
    recordId: string,
    labelIds: readonly string[],
  ): Promise<Label[]>;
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
  /** Replaces a record's labels when the module already checked the write, with `ctx` as author. */
  setLabels(
    ctx: SecurityContext,
    recordType: RecordType,
    recordId: string,
    labelIds: readonly string[],
  ): Promise<Label[]>;
  /** Removes label links without history when a module deletes or resets its records. */
  deleteLabels(recordType: RecordType, recordIds: readonly string[]): Promise<void>;
}
