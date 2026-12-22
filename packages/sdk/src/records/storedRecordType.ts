import { getTableColumns, type SQL } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";

import { parseCalendarDate } from "../dates";
import { and, anyOf, type Orm, ormOf, type Tx } from "../db";
import type { PermissionObject, SecurityContext, Subject } from "../security";
import { parseUuid } from "../uuid";
import { countRecordGroups } from "./countRecordGroups";
import { countRecords } from "./countRecords";
import { type RecordListSource, listRecords } from "./listRecords";
import { readableConditionOf } from "./recordProperty";
import type { RecordStorage } from "./recordStorage";
import type {
  FieldKind,
  PortRecord,
  RecordPort,
  RecordProcessCapabilities,
  RecordTypeRegistration,
} from "./recordTypeRegistration";

/** Fills computed values after a page or an id read. No caller means a raw load. */
export type RecordCompletion = (
  records: readonly PortRecord[],
  ctx?: SecurityContext,
) => readonly PortRecord[] | Promise<readonly PortRecord[]>;

/** What a plain uuid record type names once so the SDK can read it. */
export interface StoredRecordInput<Table extends PgTable = PgTable> {
  /** The table and the column of each plain field. */
  storage: RecordStorage<Table>;
  /** The permission object and the fields an update may change. */
  permissions: {
    object: PermissionObject;
    editableFields: readonly string[];
    sensitiveFields?: readonly string[];
    updateFieldsByAction?: true;
  };
  /** The names and fields screens show. */
  port: Pick<RecordPort, "label" | "labelPlural" | "title" | "fields">;
  /** The employee this record is about. Absent means every row is public. */
  subject?: AnyPgColumn;
  /** Offer `count` for list totals. */
  count?: true;
  /** Process hooks other than `readSubjects`, which the factory supplies. */
  processes?: Omit<RecordProcessCapabilities, "readSubjects">;
  /** Fills computed values after a page or an id read. No caller means a raw load. */
  complete?: RecordCompletion;
}

/**
 * List, checked read, subjects and the optional total, groups and process subjects of a record
 * type whose plain columns live in one table. A direct read with no grant is empty. A list still
 * refuses that caller.
 */
export function storedRecordType<Table extends PgTable>(db: Orm, input: StoredRecordInput<Table>) {
  const mapped = mapStorage(input);
  const source: RecordListSource<Table> = {
    db,
    storage: input.storage,
    title: input.storage.columns[input.port.title]!,
    titleField: input.port.title,
    scope: mapped.scope,
    fields: input.port.fields,
    toRecord: (row) => toRecord(mapped, row),
  };
  const groupable = input.port.fields.some((field) => field.groupable);
  return {
    graphqlType: "RecordRow",
    canonicalId: parseUuid,
    loadRecords: async (ids) => byId(await finishRows(mapped, await rowsByIds(mapped, db, ids))),
    subjectsOf: async (ids) =>
      rowsTo(mapped, await rowsByIds(mapped, db, ids), (row) => subjectOf(mapped, row)),
    permissions: input.permissions,
    ...(input.processes && {
      processes: {
        ...input.processes,
        readSubjects: async (tx, ids) =>
          rowsTo(mapped, await rowsByIds(mapped, tx, ids), (row) => employeeOf(mapped, row)),
      },
    }),
    port: {
      label: input.port.label,
      labelPlural: input.port.labelPlural,
      title: input.port.title,
      fields: input.port.fields,
      storage: input.storage,
      list: async (ctx, args) => {
        const page = await listRecords(ctx, args, source);
        const records = await finish(
          mapped,
          page.edges.map(({ node }) => node),
          ctx,
        );
        return {
          ...page,
          edges: page.edges.map((edge, index) => ({ ...edge, node: records[index]! })),
        };
      },
      ...(groupable && { groups: (ctx, args) => countRecordGroups(ctx, args, source) }),
      ...(input.count && { count: (ctx, args) => countRecords(ctx, args, source) }),
      read: async (ctx, ids) => {
        const canonical = canonicalIds(ids);
        if (canonical.length === 0) return new Map<string, PortRecord>();
        const readable = await readableConditionOf(ctx, source, { emptyOnNoGrant: true });
        return byId(
          await finishRows(mapped, await selectRows(mapped, db, canonical, readable), ctx),
        );
      },
    },
  } satisfies RecordTypeRegistration & { port: RecordPort };
}

interface MappedColumn {
  key: string;
  column: AnyPgColumn;
  kind?: FieldKind;
}

interface MappedStorage {
  object: PermissionObject;
  table: PgTable;
  id: AnyPgColumn;
  idKey: string;
  titleField: string;
  scope: { object: PermissionObject; subject?: AnyPgColumn };
  subjectKey?: string;
  columns: ReadonlyMap<string, MappedColumn>;
  complete?: RecordCompletion;
}

function mapStorage<Table extends PgTable>(input: StoredRecordInput<Table>): MappedStorage {
  const object = input.permissions.object;
  const storage = input.storage;
  if (storage.money && Object.keys(storage.money).length > 0) {
    refuse(object, "money columns are not supported");
  }
  const tableColumns = getTableColumns(storage.table);
  const keyOf = (column: AnyPgColumn) =>
    Object.entries(tableColumns).find(([, each]) => each === column)?.[0];
  const idKey = keyOf(storage.id);
  if (storage.id.columnType !== "PgUUID") refuse(object, "id column must be a uuid");
  if (!idKey) refuse(object, "id column is not on the table");
  const title = storage.columns[input.port.title];
  if (!title) refuse(object, `title field "${input.port.title}" has no column`);
  if (!title.notNull) refuse(object, `title column "${title.name}" must not be null`);
  let subjectKey: string | undefined;
  if (input.subject) {
    subjectKey = keyOf(input.subject);
    if (!subjectKey) refuse(object, "subject column is not on the table");
    if (input.subject.columnType !== "PgUUID") refuse(object, "subject column must be a uuid");
  }
  const kinds = new Map(input.port.fields.map((field) => [field.name, field.kind]));
  const columns = new Map<string, MappedColumn>();
  for (const [field, column] of Object.entries(storage.columns)) {
    const key = keyOf(column);
    if (!key) refuse(object, `column "${field}" is not on the table`);
    const kind = kinds.get(field);
    const columnType = column.columnType;
    if (kind === "date" && columnType !== "PgDate" && columnType !== "PgDateString")
      refuse(object, `date field "${field}" needs a date column, not ${columnType}`);
    if (kind === "datetime" && columnType !== "PgTimestamp" && columnType !== "PgTimestampString")
      refuse(object, `datetime field "${field}" needs a timestamp column`);
    columns.set(field, { key, column, kind });
  }
  return {
    object,
    table: storage.table,
    id: storage.id,
    idKey,
    titleField: input.port.title,
    scope: input.subject ? { object, subject: input.subject } : { object },
    ...(subjectKey && { subjectKey }),
    columns,
    ...(input.complete && { complete: input.complete }),
  };
}

function refuse(object: PermissionObject, message: string): never {
  throw new Error(`${object}: ${message}`);
}

function canonicalIds(ids: readonly string[]): string[] {
  return ids.flatMap((id) => parseUuid(id) ?? []);
}

async function rowsByIds(
  mapped: MappedStorage,
  db: Orm | Tx,
  ids: readonly string[],
): Promise<Record<string, unknown>[]> {
  const canonical = canonicalIds(ids);
  return canonical.length === 0 ? [] : selectRows(mapped, db, canonical);
}

async function selectRows(
  mapped: MappedStorage,
  db: Orm | Tx,
  canonical: readonly string[],
  readable?: SQL,
): Promise<Record<string, unknown>[]> {
  return ormOf(db)
    .select()
    .from(mapped.table)
    .where(and(anyOf(mapped.id, canonical), readable));
}

function byId(records: readonly PortRecord[]): Map<string, PortRecord> {
  return new Map(records.map((record) => [record.id, record]));
}

function rowsTo<Value>(
  mapped: MappedStorage,
  rows: readonly Record<string, unknown>[],
  value: (row: Record<string, unknown>) => Value,
): Map<string, Value> {
  return new Map(rows.map((row) => [rowId(mapped, row), value(row)]));
}

async function finishRows(
  mapped: MappedStorage,
  rows: readonly Record<string, unknown>[],
  ctx?: SecurityContext,
): Promise<PortRecord[]> {
  return finish(
    mapped,
    rows.map((row) => toRecord(mapped, row)),
    ctx,
  );
}

async function finish(
  mapped: MappedStorage,
  records: readonly PortRecord[],
  ctx?: SecurityContext,
): Promise<PortRecord[]> {
  if (!mapped.complete) return [...records];
  const done = [...(await mapped.complete(records, ctx))];
  const kept = done.every(
    (record, index) => record.id === records[index]?.id && record.title === records[index]?.title,
  );
  if (done.length !== records.length || !kept) {
    refuse(mapped.object, "complete must keep each record's id, order and title");
  }
  return done;
}

function toRecord(mapped: MappedStorage, row: Record<string, unknown>): PortRecord {
  const id = rowId(mapped, row);
  const values: Record<string, unknown> = {};
  for (const [field, column] of mapped.columns) {
    values[field] = wireValue(column.kind, column.column, row[column.key]);
  }
  const title = values[mapped.titleField];
  if (typeof title !== "string") refuse(mapped.object, `record ${id} title is not text`);
  return { id, title, values };
}

function wireValue(kind: FieldKind | undefined, column: AnyPgColumn, value: unknown): unknown {
  if (value == null) return null;
  if (kind === "number") {
    if (typeof value === "number" || typeof value === "bigint") return Number(value);
    if (typeof value !== "string" || value.trim() === "") return value;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : value;
  }
  const columnType = column.columnType;
  if (columnType === "PgDate" || columnType === "PgDateString") {
    const day = value instanceof Date ? value.toISOString().slice(0, 10) : value;
    if (typeof day !== "string") return value;
    const date = /^\d{4}-\d{2}-\d{2}/.test(day) ? day.slice(0, 10) : day;
    return parseCalendarDate(date) ?? value;
  }
  if (columnType !== "PgTimestamp" && columnType !== "PgTimestampString") return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== "string") return value;
  // A timestamp with no zone is UTC. `new Date` would read it in the server's zone.
  const text = value.trim().replace(" ", "T");
  const zoned = /(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(text);
  const instant = new Date(zoned ? text : `${text}Z`);
  return Number.isNaN(instant.getTime()) ? value : instant.toISOString();
}

function rowId(mapped: MappedStorage, row: Record<string, unknown>): string {
  const id = row[mapped.idKey];
  if (typeof id !== "string") refuse(mapped.object, "record id is not a uuid");
  return id;
}

function subjectOf(mapped: MappedStorage, row: Record<string, unknown>): Subject {
  const value = mapped.subjectKey ? row[mapped.subjectKey] : "public";
  return typeof value === "string" ? value : "public";
}

function employeeOf(mapped: MappedStorage, row: Record<string, unknown>): string | null {
  const value = mapped.subjectKey ? row[mapped.subjectKey] : null;
  return typeof value === "string" ? value : null;
}
