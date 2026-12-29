import { type Column, getTableColumns, type SQL } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";

import { and, anyOf, type Orm, ormOf, sql, type Tx } from "../db";
import {
  inRecordScope,
  type PermissionObject,
  type SecurityContext,
  type Subject,
} from "../security";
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
  RecordProperty,
  RecordPropertyValue,
  RecordTypeRegistration,
} from "./recordTypeRegistration";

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
  port: Pick<RecordPort, "label" | "labelPlural" | "title" | "fields" | "closedWhen">;
  /** The employee this record is about. Absent means every row is public. */
  subject?: AnyPgColumn;
  /** Offer `count` for list totals. */
  count?: true;
  /** Process hooks other than `readSubjects`, which the factory supplies. */
  processes?: Omit<RecordProcessCapabilities, "readSubjects">;
  /** Grants narrow list, total, groups and id read by this property. Its values are static. */
  property?: Extract<RecordProperty, { values: readonly RecordPropertyValue[] }>;
  /** Fills computed values after a page or an id read. No caller means a raw load. */
  complete?: RecordCompletion;
}

export type RecordCompletion = (
  records: readonly PortRecord[],
  ctx?: SecurityContext,
) => readonly PortRecord[] | Promise<readonly PortRecord[]>;

/**
 * Lists, reads and names the subject of a plain record stored in one table.
 * A direct read with no grant is empty; a list still refuses that caller.
 */
export function storedRecordType<Table extends PgTable>(
  db: Orm,
  input: StoredRecordInput<Table>,
): Extract<RecordTypeRegistration, { subjectsOf: unknown }> & { port: RecordPort } {
  const keys = selectKeys(input);
  const reads = readsOf(input, keys);
  const property = readingProperty(input);
  const source: RecordListSource<Table> = {
    db,
    storage: input.storage,
    title: input.storage.columns[input.port.title]!,
    titleField: input.port.title,
    scope: { object: input.permissions.object, ...(input.subject && { subject: input.subject }) },
    ...(property && { property }),
    fields: input.port.fields,
    toRecord: (row) => reads.record(row),
  };
  const groupable = input.port.fields.some((field) => field.groupable);
  return {
    graphqlType: "RecordRow",
    canonicalId: parseUuid,
    loadRecords: async (ids) => reads.byId(await reads.rows(db, canonicalIds(ids))),
    subjectsOf: (ids, tx) => reads.people(tx ?? db, canonicalIds(ids), "public"),
    permissions: input.permissions,
    ...(input.property && { property: input.property }),
    ...(input.processes && {
      processes: {
        ...input.processes,
        readSubjects: (tx, ids) => reads.people(tx, canonicalIds(ids), null),
      },
    }),
    port: {
      ...input.port,
      storage: input.storage,
      list: async (ctx, args) => {
        const page = await listRecords(ctx, args, source);
        const records = await reads.finish(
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
      read: async (ctx, ids, tx) => {
        const canonical = canonicalIds(ids);
        if (canonical.length === 0) return new Map<string, PortRecord>();
        const subject = input.subject ?? sql`null::uuid`;
        const readable = input.property
          ? await readableConditionOf(ctx, source)
          : await plainReadable(ctx, input.permissions.object, subject);
        return reads.byId(await reads.rows(tx ?? db, canonical, readable), ctx);
      },
    },
  };
}

const TEXT_COLUMN = new Set(["PgText", "PgVarchar", "PgChar"]);

interface SelectKeys {
  id: string;
  subject?: string;
  fields: ReadonlyMap<string, string>;
}

function selectKeys(input: StoredRecordInput): SelectKeys {
  const object = input.permissions.object;
  const storage = input.storage;
  if (storage.money && Object.keys(storage.money).length > 0) {
    refuse(object, "money columns are not supported");
  }
  const columns = getTableColumns(storage.table);
  const id = columnKey(columns, storage.id);
  if (storage.id.columnType !== "PgUUID") refuse(object, "id column must be a uuid");
  if (!id) refuse(object, "id column is not on the table");
  const title = storage.columns[input.port.title];
  if (!title) refuse(object, `title field "${input.port.title}" has no column`);
  if (!title.notNull) refuse(object, `title column "${title.name}" must not be null`);
  if (!TEXT_COLUMN.has(title.columnType))
    refuse(object, `title column "${title.name}" is not text`);
  const subject = input.subject ? columnKey(columns, input.subject) : undefined;
  if (input.subject && !subject) refuse(object, "subject column is not on the table");
  if (input.subject && input.subject.columnType !== "PgUUID")
    refuse(object, "subject column must be a uuid");
  if (input.property && !input.subject) refuse(object, "property needs a subject column");
  const kinds = new Map(input.port.fields.map((field) => [field.name, field.kind]));
  const fields = new Map<string, string>();
  for (const [field, column] of Object.entries(storage.columns)) {
    const key = columnKey(columns, column);
    if (!key) refuse(object, `column "${field}" is not on the table`);
    acceptColumn(object, field, column, kinds.get(field));
    fields.set(field, key);
  }
  return subject ? { id, subject, fields } : { id, fields };
}

function acceptColumn(
  object: PermissionObject,
  field: string,
  column: AnyPgColumn,
  kind: FieldKind | undefined,
): void {
  if (kind === "date" && column.columnType !== "PgDateString") {
    refuse(object, `field "${field}" needs a string date column; use a custom record type`);
  }
  if (kind === "datetime" && column.columnType !== "PgTimestamp") {
    refuse(object, `field "${field}" needs a Date timestamp column; use a custom record type`);
  }
  if (kind === "number" && column.dataType !== "number") {
    refuse(object, `field "${field}" needs a number column; use a custom record type`);
  }
  if (
    (kind === "text" || kind === "choice" || kind === "markdown") &&
    !TEXT_COLUMN.has(column.columnType)
  ) {
    refuse(object, `field "${field}" needs a text column; use a custom record type`);
  }
  if (kind === "boolean" && column.columnType !== "PgBoolean") {
    refuse(object, `field "${field}" needs a boolean column; use a custom record type`);
  }
}

function columnKey(columns: object, column: AnyPgColumn): string | undefined {
  return Object.entries(columns).find(([, each]) => each === column)?.[0];
}

/** List and id read use this copy. A sensitive value with no subject is null; the registration keeps the caller's property. */
function readingProperty(input: StoredRecordInput): StoredRecordInput["property"] {
  const property = input.property;
  const subject = input.subject;
  if (!property || !subject) return property;
  const sensitive = property.values.flatMap((value) => (value.sensitive ? [value.value] : []));
  if (sensitive.length === 0) return property;
  const stored = property.expression;
  return {
    ...property,
    expression: sql`case when ${subject} is null and ${stored} in (${sql.join(
      sensitive.map((value) => sql`${value}`),
      sql`, `,
    )}) then null else ${stored} end`,
  };
}

function canonicalIds(ids: readonly string[]): string[] {
  return ids.flatMap((id) => parseUuid(id) ?? []);
}

/** The id reads of one stored record type. `input` and the select keys stay in this one place. */
function readsOf(input: StoredRecordInput, keys: SelectKeys) {
  return {
    async rows(database: Orm | Tx, ids: readonly string[], readable?: SQL) {
      if (ids.length === 0) return [];
      return ormOf(database)
        .select()
        .from(input.storage.table)
        .where(and(anyOf(input.storage.id, ids), readable));
    },
    record(row: Record<string, unknown>): PortRecord {
      const values: Record<string, unknown> = {};
      for (const [field, key] of keys.fields) {
        const value = row[key];
        values[field] = value instanceof Date ? value.toISOString() : (value ?? null);
      }
      return { id: row[keys.id] as string, title: values[input.port.title] as string, values };
    },
    async finish(records: readonly PortRecord[], ctx?: SecurityContext) {
      if (!input.complete) return [...records];
      const ids = records.map((record) => record.id);
      const titles = records.map((record) => record.title);
      const done = [...(await input.complete(records, ctx))];
      const kept = done.every(
        (record, index) => record.id === ids[index] && record.title === titles[index],
      );
      if (done.length !== ids.length || !kept) {
        refuse(input.permissions.object, "complete must keep each record's id, order and title");
      }
      return done;
    },
    async byId(found: readonly Record<string, unknown>[], ctx?: SecurityContext) {
      const records = await this.finish(
        found.map((row) => this.record(row)),
        ctx,
      );
      return new Map(records.map((record) => [record.id, record]));
    },
    async people<Fallback extends Subject | null>(
      database: Orm | Tx,
      ids: readonly string[],
      fallback: Fallback,
    ) {
      const found = await this.rows(database, ids);
      return new Map(
        found.map((row) => {
          const value = keys.subject ? row[keys.subject] : fallback;
          return [row[keys.id] as string, typeof value === "string" ? value : fallback];
        }),
      );
    },
  };
}

async function plainReadable(
  ctx: SecurityContext,
  object: PermissionObject,
  subject: Column | SQL,
): Promise<SQL> {
  const scope = await ctx.recordScope(object, "read");
  return scope === "none" ? sql`false` : inRecordScope(scope, subject);
}

function refuse(object: PermissionObject, message: string): never {
  throw new Error(`${object}: ${message}`);
}
