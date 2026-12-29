import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

import type { ApplicationError } from "../applicationError";
import type { CustomFieldValues, FieldShownWhen } from "../customFields";
import type { CalendarDate } from "../dates";
import type { Connection, Orm, PageArgs, Tx } from "../db";
import type { PermissionObject, RecordScope, SecurityContext, Subject } from "../security";
import type { RecordType } from "./recordHistory";
import type { RecordStorage } from "./recordStorage";

/**
 * What core needs from the module that owns a record type. Who reads its records follows the
 * permission scope over their subjects, or, for a record no scope describes, the type's own rule.
 */
export type RecordTypeRegistration = RecordTypeBasics & (ScopedReading | OwnReading);

interface RecordTypeBasics {
  /** The GraphQL type of its records, such as "Employee"; resolves `RecordChange.record`. */
  graphqlType: string;
  /** The id as history stores it, such as an employee's lowercase uuid; null when it names no record. */
  canonicalId(recordId: string): string | null;
  /**
   * The records that still exist among these canonical ids, by id; core keeps those the caller may
   * read. Return archived records too, and throw when loading fails: a nightly job deletes the
   * attachments of every record left out.
   */
  loadRecords(ids: readonly string[]): Promise<Map<string, unknown>>;
  /** The change fields in its history whose values are ids of another record type, by field. */
  references?: Partial<Record<string, RecordType>>;
  /**
   * A record type among `references` whose very existence is private: a history page leaves out
   * each line naming one of its records the reader may not read, instead of hiding the values.
   */
  omitsLinesAbout?: RecordType;
  /**
   * Fields whose very change is private, such as the day a person leaves: history leaves a change
   * to one out where `hiddenFields` hides it, and the whole line when it changed nothing else.
   */
  omitsHiddenChangesOf?: readonly string[];
  /**
   * True when people may attach files to its records, each read and changed by the record's
   * rights; a type with them off refuses every attachment path as a type nobody registered.
   */
  attachments?: boolean;
  /**
   * Why nobody may delete this record's files now, as a sentence the screen and a refused caller
   * show, or null when whoever may change the record may delete them. Adding a file stays
   * possible. `record` is the one `loadRecords` or the property's `readRecords` returns. Absent
   * when files may always be deleted.
   */
  keepAttachments?(record: unknown): string | null;
  /**
   * The earliest time from which this caller may see each record's files, by canonical id: one
   * added before it is left out of lists and refused by id, as if it were not there. A record left
   * out shows every file. Called only for records the caller may read; history still names the
   * files unless `hiddenFields` includes "attachments". Absent when readers see every file.
   */
  attachmentsReadableSince?(
    ctx: SecurityContext,
    recordIds: readonly string[],
  ): Promise<ReadonlyMap<string, Date>>;
  /**
   * Short notes for an approval of these records, as this reader may see them. Absent when the
   * type has none. Core does not call it for a title-only read.
   */
  approvalNotes?(
    ctx: SecurityContext,
    ids: readonly string[],
  ): Promise<Map<string, readonly string[]>>;
  /**
   * What an approver reads about each of these records beside the decision, by record id, as this
   * reader may see it. Absent when core's own description of the record is enough.
   */
  approvalDetails?(
    ctx: SecurityContext,
    ids: readonly string[],
  ): Promise<Map<string, readonly ApprovalDetail[]>>;
  /** True when people may label these records with the instance's shared labels. */
  labels?: boolean;
  /** True when people may give each of these records a colour, shown as a dot before its name. Needs a `port`. */
  colour?: boolean;
  /**
   * The change fields in each record's history whose values the caller may not read, such as a
   * sensitive custom field's, by record id; `subjects` holds the ones the caller already read. Core
   * refuses to save one. One the record itself answers as empty is left out of its forms and
   * cannot be edited in a list.
   */
  hiddenFields?(
    ctx: SecurityContext,
    recordIds: readonly string[],
    subjects?: ReadonlyMap<string, Subject>,
  ): Promise<Map<string, ReadonlySet<string>>>;
  /**
   * Starts a new record from the one with `id` under `name`, inside `tx`, and returns its id;
   * absent when records of the type cannot be cloned. It checks the caller's permission.
   */
  clone?: (ctx: SecurityContext, tx: Tx, input: { id: string; name: string }) => Promise<string>;
  /**
   * How a record is created from its field values, on a page, by an agent or from an imported
   * spreadsheet; absent when only the module creates its records. Needs `storage` on the port.
   */
  create?: RecordCreate;
  /** What a process needs to run on its records; absent when no process may be about one. */
  processes?: RecordProcessCapabilities;
  /**
   * Runs after core saves one of its plain fields, inside the same transaction, so the module can
   * publish or react: an `ApplicationError` shows as a refusal under the field, and any other error
   * rolls the save back and shows as an unexpected error.
   */
  fieldSaved?(ctx: SecurityContext, tx: Tx, change: FieldSavedChange): Promise<void>;
  /** Where its records keep custom field values; absent when modules may not add fields to it. */
  customFields?: RecordCustomFields;
}

/** One plain-text line an approver reads about a record, such as "Category" and "Meals". */
export interface ApprovalDetail {
  label: string;
  value: string;
}

/** How core reads a record type's custom field values and describes it to Settings; its own update writes them. */
export interface RecordCustomFields {
  /** What the record type is called in Settings, such as "People". */
  label: string;
  /** Its own fields, before any module or Settings field; Settings lists them as built-in. */
  builtInFields: readonly FieldDescription[];
  /** Whether its records show in a list a custom field may add a column to. */
  hasList: boolean;
  /** The values of these records that exist, by id; an empty object for a record without any. */
  read(db: Orm | Tx, ids: readonly string[]): Promise<Map<string, CustomFieldValues>>;
  /**
   * The values of these records the caller may read, by id, in one query with the type's reading
   * rule; without it, core checks that rule before `read`.
   */
  readReadable?(
    ctx: SecurityContext,
    db: Orm | Tx,
    ids: readonly string[],
  ): Promise<Map<string, CustomFieldValues>>;
  /** The JSONB column holding them, for queries across records. */
  column: AnyPgColumn;
}

/** One plain field core saved on a module record, with the value before and after. */
export interface FieldSavedChange {
  recordId: string;
  field: string;
  oldValue: unknown;
  newValue: unknown;
}

/** How a process reads the records it runs on, inside the run's transaction. */
export interface RecordProcessCapabilities {
  /** The records among these ids that exist, each with the employee it is about, null for nobody. */
  readSubjects(tx: Tx, ids: readonly string[]): Promise<Map<string, string | null>>;
  /** The date fields an `on_record_date` trigger may name; none when absent. */
  dateFields?: readonly string[];
  /**
   * The records whose `field`, one of `dateFields`, falls between these days, inclusive: id → date.
   * Given `recordIds`, only those, held so they cannot change before `tx` ends.
   */
  findByDateBetween?(
    tx: Tx,
    input: {
      field: string;
      from: CalendarDate;
      until: CalendarDate;
      recordIds?: readonly string[];
    },
  ): Promise<Map<string, CalendarDate>>;
  /** The employee fields a step may name, such as a task's "assignee"; none when absent. */
  employeeFields?: readonly string[];
  /**
   * The record's employee fields as they are now, by field, null when empty; null when it is gone.
   * Given `fields`, it may leave out the others.
   */
  readEmployees?(
    tx: Tx,
    id: string,
    fields?: readonly string[],
  ): Promise<Record<string, string | null> | null>;
  /** The person-list fields a notify step may name, such as a project's "members"; none when absent. */
  employeeListFields?: readonly string[];
  /**
   * The record's person-list fields as they are now, by field, each an array of employee ids, empty
   * when nobody; null when the record is gone. Given `fields`, it may leave out the others.
   */
  readEmployeeLists?(
    tx: Tx,
    id: string,
    fields?: readonly string[],
  ): Promise<Record<string, readonly string[]> | null>;
}

interface ScopedReading {
  /**
   * The subject of each record that still exists among these canonical ids, by id, or "public";
   * core decides from it who may read the record, its history and what they may do to it. Read
   * through `tx` when core gives one, so a record created in it is found.
   */
  subjectsOf(ids: readonly string[], tx?: Tx): Promise<Map<string, Subject>>;
  /** The subject of a record known to exist, from its canonical id alone, for callers that need no `subjectsOf` read. */
  subjectOf?(id: string): Subject;
  /**
   * Its permission object, and the fields an update may change by their input names, for `access`:
   * the ordinary `editableFields` through grants with "*" or naming them, and the `sensitiveFields`,
   * never among them, only through grants naming them in their own `sensitiveFields`.
   */
  permissions: {
    object: PermissionObject;
    editableFields: readonly string[];
    sensitiveFields?: readonly string[];
    /** For fields changed by dedicated operations that use the update action without field grants. */
    updateFieldsByAction?: true;
  };
  /** One registered property of its records, which grants narrow their reach by; absent when it has none. */
  property?: RecordProperty;
  /** How screens list and read its records; absent when they may not. */
  port?: RecordPort;
}

/** One value of a registered property, its label, and whether a plain grant withholds it. */
export interface RecordPropertyValue {
  value: string;
  label: string;
  sensitive: boolean;
}

/**
 * One property of a record type, which grants narrow their reach by: its values are either static
 * for module types or loaded live for core record types, and its stored value is read per record.
 */
export type RecordProperty = RecordPropertyBase &
  (
    | {
        /** The static values of a module record type. */
        values: readonly RecordPropertyValue[];
        loadValues?: never;
      }
    | {
        /** The live values of a core record type whose values change at runtime. */
        loadValues: (tx?: Tx) => Promise<readonly RecordPropertyValue[]>;
        values?: never;
      }
  );

interface RecordPropertyBase {
  /** The property key grants name in `onlyRecords`, such as "shared". */
  name: string;
  /** The subject, stored value and payload of each existing record from the same row. With `tx`,
   * reads and locks those rows in that transaction. A null subject limits reach to owner and system.
   */
  readRecords(ids: readonly string[], tx?: Tx): Promise<Map<string, RecordPropertyRow>>;
  /** The SQL expression of the stored value, for list filters before paging. */
  expression: SQL;
  /**
   * Set when a record may say itself who reads it. One that does is read by grants on `all` and by
   * the scope of its sharing, by no other grant; one that does not follows the grants.
   */
  sharing?: RecordPropertySharing;
}

/** How the records of a property are shared, each way named by a text the record stores. */
export interface RecordPropertySharing {
  /** The SQL expression of the stored way, null for a record that follows the grants. */
  expression: SQL;
  /** The scope each way reaches for this caller; a way left out reaches nobody. */
  scopesOf(ctx: SecurityContext): Promise<ReadonlyMap<string, RecordScope>>;
}

/** A property-bearing record and the facts that authorize that same version of it. */
export interface RecordPropertyRow {
  subject: Subject | null;
  value: string | null;
  record: unknown;
  /** How this record is shared, as the property's `sharing` names it; null or absent leaves reading to grants. */
  sharing?: string | null;
}

interface OwnReading {
  /**
   * The canonical ids among these whose records still exist and the caller may read, such as a
   * task's holder and the person who asked; a gone record's id only when its type lets the caller
   * read gone records, as a document's does for whoever reads every category.
   */
  readableIds(ctx: SecurityContext, ids: readonly string[]): Promise<Set<string>>;
  /**
   * The ids among these whose records the caller may change now, such as an open task's for its
   * assignee and asker; without it, its records are read-only through `access`.
   */
  editableIds?(ctx: SecurityContext, ids: readonly string[]): Promise<Set<string>>;
  /** The ids among these whose records the caller may delete now; without it, nobody deletes through `access`. */
  deletableIds?(ctx: SecurityContext, ids: readonly string[]): Promise<Set<string>>;
  /** The fields an editable record's update may change, by their input names; custom fields add theirs. */
  editableFields?: readonly string[];
  /**
   * How screens list and read its records, with the permission object whose read grants make the
   * type show to a caller; absent when they may not.
   */
  port?: RecordPort & { object: PermissionObject };
}

/**
 * What a record type offers so Broccoli lists and reads its records generically: its fields, and a
 * page and a bulk read, each returning only what the caller may read through the type's own rules.
 */
export interface RecordPort {
  /** What one record is called, such as "Job". */
  label: string;
  labelPlural: string;
  /** The text field that names a record, such as "reference". */
  title: string;
  fields: readonly FieldDescription[];
  /** Closed records stay readable but leave the pickers for setting a link. */
  closedWhen?: RecordClosedWhen;
  /** One keyset page of the records the caller may read that meet `args`, in its order. */
  list(ctx: SecurityContext, args: RecordListArgs): Promise<Connection<PortRecord>>;
  /**
   * How many records the caller may read that meet `args` hold each value of a field marked
   * `groupable`, in no set order; required when a field is groupable. `countRecordGroups` builds it.
   */
  groups?(ctx: SecurityContext, args: RecordGroupArgs): Promise<RecordGroup[]>;
  /**
   * How many records the caller may read meet `args`, for a list's total: what `list` would
   * include before pagination, under the same read permissions and conditions including search
   * and labels;
   * absent means the type offers no total. `countRecords` builds it.
   */
  count?(ctx: SecurityContext, args: RecordCountArgs): Promise<number>;
  /**
   * The records among these canonical ids the caller may read, by id; through `tx` when Broccoli
   * gives one, so a record created in it is found.
   */
  read(ctx: SecurityContext, ids: readonly string[], tx?: Tx): Promise<Map<string, PortRecord>>;
  /**
   * Markdown describing these records to `ctx`, by canonical id; absent when core's own description
   * is enough. It must honour the reader's access to the fields and related records it reads.
   */
  describe?(ctx: SecurityContext, ids: readonly string[]): Promise<Map<string, string>>;
  /**
   * The table and columns its plain fields are stored in; absent while a module writes its own
   * saves. With it, Broccoli saves those fields itself and `listRecords` takes it in place of
   * `table`, `id` and `columns`.
   */
  storage?: RecordStorage;
}

/** A record is closed when this filterable choice field holds one of these option ids. */
export interface RecordClosedWhen {
  field: string;
  values: readonly string[];
}

/** A field of a record type as screens see it. */
export interface FieldDescription {
  /** Its key in `PortRecord.values`, and the field its history changes name. */
  name: string;
  label: string;
  kind: FieldKind;
  /** A choice field's options. */
  options?: readonly FieldOption[];
  /** A field a person never leaves empty; Broccoli refuses to create or save it blank. A choice's menu then offers no None. */
  required?: boolean;
  /** A choice field's option id a blank form starts with, and a new record gets when given none. */
  default?: string;
  /** The most characters a text or Markdown field holds; Markdown holds 20,000 when absent. */
  maxLength?: number;
  /** The least a number field holds, or a money field in whole units of its currency. */
  min?: number;
  /** The most a number field holds, or a money field in whole units of its currency. */
  max?: number;
  /** Whether a number field holds whole numbers only. */
  integer?: boolean;
  /** A number field's money as an ISO 4217 currency code, such as `GBP`, or a money field's fixed code, `"company"` to start in the company currency, or absent for any currency with no default. */
  currency?: string;
  /**
   * A link field's record type, exactly as registered: one with a port, of this module or a module it
   * depends on, or core's `location`.
   */
  to?: string;
  filterable?: boolean;
  sortable?: boolean;
  /** Whether a record list's word search reads this text or markdown field beside the title. */
  searchable?: boolean;
  /** A filterable choice, person or boolean field a list may group its records by. */
  groupable?: boolean;
  /**
   * A read-only field's path, a link field, a dot, then a field of the linked record, such as
   * `asset.name`: Broccoli reads its value through the linked record's port with the reader's own
   * rights and stores nothing. To filter, sort or group by it, the port's storage names its SQL
   * expression in `expressions`.
   */
  formula?: string;
  /**
   * Shows the field only while another choice or link field of the record holds one of these
   * values; forms, record pages and agents read it with `isFieldShown`. Absent: always shown.
   */
  shownWhen?: FieldShownWhen;
  /**
   * A date before today shows in red when this is `NEGATIVE`. Today and later stay plain. Only a
   * date field may set it, and any other value is refused at startup.
   */
  pastTone?: "NEGATIVE";
}

/** One value a choice field offers. */
export interface FieldOption {
  id: string;
  label: string;
  /** How screens show the option in colour; one without a tone reads as plain text. */
  tone?: FieldOptionTone;
  /**
   * A Phosphor component name, such as `Laptop`, drawn before the label in lists, details and
   * status. A name that is not one is refused at startup.
   */
  icon?: string;
  /**
   * `false` for an option records may still hold but nobody can pick any more: forms and imports
   * leave it out, while lists, history and filters still name it. Absent: offered.
   */
  active?: boolean;
}

/** How a choice option reads in colour: positive green, negative red, pending amber, neutral grey. */
export type FieldOptionTone = "POSITIVE" | "NEGATIVE" | "PENDING" | "NEUTRAL";

/**
 * How a field's value is stored and shown: a person holds an employee id, people hold several (an
 * array of distinct employee ids, empty when nobody), a link a record id, money holds a MoneyJson
 * object (minor as a string and the currency's ISO 4217 code), Markdown is text screens show
 * formatted, and a date-time is an ISO 8601 instant string in UTC on the wire, shown in the
 * browser's time zone as its local date only in lists and as the local date and time to the minute
 * on hover, in details and in history. A date-time field is read-only and may be sortable, never
 * filterable, groupable or editable, and cannot be in `sensitiveFields`.
 */
export type FieldKind =
  | "text"
  | "number"
  | "money"
  | "date"
  | "datetime"
  | "boolean"
  | "choice"
  | "person"
  | "people"
  | "link"
  | "markdown"
  | "labels";

/** What `RecordPort.list` takes, checked by core against the port's fields before the call. */
export interface RecordListArgs extends PageArgs {
  /** Conditions every listed record meets, each on a field marked `filterable`. */
  filter?: readonly RecordCondition[];
  /** Only records whose title contains this text literally, ignoring case. */
  titleContains?: string;
  /**
   * Whitespace-separated words; empty or absent means no search. Every word must appear, ignoring
   * case as a literal substring, in the title or a field marked `searchable`. The API accepts at
   * most 10 words and 1000 characters.
   */
  search?: string;
  /** A field marked `sortable` to sort by, empty values last, then the title and the id ascending; title then id when absent. */
  order?: RecordOrder;
  /** The custom fields a filter or the order may name, beside the port's own fields. */
  customFields?: readonly FieldDescription[];
  /**
   * Label filters supplied by core. An empty `recordType` filter with no ids, `none` or `noneOf`,
   * or one with `mustHaveLabels`, requires a label; `none` matches only unlabelled records; `noneOf`
   * excludes any record carrying a listed label but matches unlabelled records unless labels are
   * required.
   */
  labels?: {
    recordType: RecordType;
    anyOf?: readonly string[];
    none?: true;
    /** Records with none of these labels match, including records without labels. */
    noneOf?: readonly string[];
    /** Require at least one label even when `noneOf` is given, as for a nonempty label filter. */
    mustHaveLabels?: true;
    /** Each further set of ids must also match at least one of the record's labels. */
    alsoAnyOf?: readonly (readonly string[])[];
  };
}

/** What `RecordPort.count` takes: the list's conditions, without order or page. */
export type RecordCountArgs = Pick<
  RecordListArgs,
  "filter" | "titleContains" | "search" | "customFields" | "labels"
>;

/** What `RecordPort.groups` takes: the list's conditions, without order or page, and the field to group by. */
export type RecordGroupArgs = RecordCountArgs & { field: string };

/**
 * One value of a field among the records that meet the conditions, and how many hold it: the value
 * a filter's `equals` takes; null for the records without one.
 */
export interface RecordGroup {
  value: string | boolean | null;
  count: number;
}

/**
 * A checked condition on one field, values in its kind's stored form: equal to `equals`; equal to
 * one of `in`, none when empty; not equal to any of `notIn`, where a null field matches and an
 * empty list adds no restriction; empty or not (`isEmpty: true` matches only missing values); a
 * number or date between `from` and `to`, inclusive, either open when null; text containing
 * `contains` literally (`%` and `_` are no wildcards), ignoring case. A money filter's money values
 * are exact MoneyJson pairs; both bounds of a range and all values in one membership list must
 * share a currency. A money `notIn` also matches records in other currencies.
 */
export type RecordCondition =
  | { field: string; equals: unknown }
  | { field: string; in: readonly unknown[] }
  | { field: string; notIn: readonly unknown[] }
  | { field: string; isEmpty: boolean }
  | {
      field: string;
      from: number | string | { minor: string; currency: string } | null;
      to: number | string | { minor: string; currency: string } | null;
    }
  | { field: string; contains: string };

/** How `RecordPort.list` sorts: by one field in `direction`, then the title and the id, always ascending. */
export interface RecordOrder {
  field: string;
  direction: "ASC" | "DESC";
}

/**
 * A record as screens see it, each value in its kind's stored form: a string, a number, a
 * `YYYY-MM-DD` date, a boolean, a choice's option id, an employee id or a record id, a money value
 * `{ minor: string; currency: string }`, a `people` value an array of employee ids, empty when
 * nobody; null when empty.
 */
export interface PortRecord {
  id: string;
  title: string;
  values: Record<string, unknown>;
}

/** The record types that keep history, each registered by the module that owns it. */
export type RecordTypeRegistry = { [Type in RecordType]?: RecordTypeRegistration };

/**
 * How Broccoli creates a record of this type, in its `storage`, for pages, imports and agents. A
 * value arrives in its field's saved form: a choice's option id, a `YYYY-MM-DD` date, `MoneyJson`,
 * a link's record id, a person's employee id. A blank field is left out.
 */
export interface RecordCreate {
  /** The plain fields a person fills in; any other field is refused. */
  fields: readonly string[];
  /**
   * Values the module sets itself inside `tx`, by the names in `storage.columns`, such as the next
   * number. They win over the person's, and null empties one. Runs after `check`.
   */
  fill?: (
    ctx: SecurityContext,
    tx: Tx,
    values: Readonly<Record<string, unknown>>,
  ) => Promise<Readonly<Record<string, unknown>>>;
  /**
   * The module's refusal of each of these rows, in their order, null for a row with none; it writes
   * nothing. A create asks for its one row inside `tx`; an import's review asks for all its rows,
   * where a link to a record the import adds is left out.
   */
  check?: (
    ctx: SecurityContext,
    rows: readonly Readonly<Record<string, unknown>>[],
    tx?: Tx,
  ) => Promise<readonly (ApplicationError | null)[]>;
  /** What follows inside `tx` once the record is stored, such as an event or a linked record. */
  created?: (
    ctx: SecurityContext,
    tx: Tx,
    record: CreatedRecord & {
      /** What the person filled in, before `fill`. */
      given: Readonly<Record<string, unknown>>;
    },
  ) => Promise<void>;
  /**
   * Link fields, by name, for which an import creates a linked record no title matches, once per
   * name, through the linked type's own `create`, in the transaction of the first row that names it
   * and is created. Each lists the linked type's `create` fields that more columns of the import may
   * fill, such as a model's manufacturer; often none.
   */
  createsMissing?: Readonly<Record<string, readonly string[]>>;
}

/** A record just created: its id, and its values by name as stored. */
export interface CreatedRecord {
  id: string;
  values: Readonly<Record<string, unknown>>;
}
