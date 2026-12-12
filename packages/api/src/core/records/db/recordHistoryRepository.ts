import { and, desc, eq, inArray, lt, not, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import { type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";
import type {
  AuthorKind,
  CauseKind,
  HistoryAuthor,
  HistoryCause,
  HistoryLine,
  RecordOperation,
  RecordType,
} from "@getbroccoli/sdk/records";

import type { KeysetRow } from "@getbroccoli/sdk/db";
import { recordHistory } from "./recordHistoryTable";

/** Record history stored in Postgres; lines are only ever appended or purged by record type. */
export interface RecordHistoryRepository {
  /** Inserts the lines in one statement and returns them in the same order. */
  insert(lines: readonly NewHistoryLine[]): Promise<HistoryLine[]>;
  /** Up to `limit` of one record's lines that pass its field filter, newest first, older than the line `after`. */
  findPage(query: HistoryPageQuery): Promise<KeysetRow<HistoryLine, HistorySortValues>[]>;
  /** Up to `limit` lines of each of these records, newest first, older than the line `after`, by record id; one query. */
  findPages(
    query: HistoryPagesQuery,
  ): Promise<Map<string, KeysetRow<HistoryLine, HistorySortValues>[]>>;
  /**
   * Each record's newest line that adds `value` to the ", "-joined list in `field`, whose old
   * value did not list it, by record id; records without one are left out, in one query.
   */
  findNewestListAdditions(query: NewestListAdditionQuery): Promise<Map<string, HistoryLine>>;
  /** Who made each of these records, as its oldest CREATED line names them, by record id; records without one are left out. */
  findCreators(
    recordType: RecordType,
    recordIds: readonly string[],
  ): Promise<Map<string, HistoryAuthor>>;
  /** Whether a line of the record type gives the field a value, old or new. */
  holdsValue(recordType: RecordType, field: string): Promise<boolean>;
  /** Deletes every line of one record type; returns how many. */
  deleteRecordType(recordType: RecordType): Promise<number>;
  /** The newest line's id, or zero when history is empty. */
  readWatermark(): Promise<bigint>;
  /** The watermark and each record type's changes since a cutoff, read together; unknown without a cutoff. */
  readChangesSince(cutoff: bigint | null): Promise<{
    watermark: bigint;
    changes: RecordTypeChanges[] | null;
  }>;
}

/** How one record type's records changed since a cutoff, each record counted once. */
export interface RecordTypeChanges {
  recordType: string;
  created: number;
  updated: number;
  deleted: number;
  createdThenDeleted: number;
}

export type NewHistoryLine = Omit<HistoryLine, "id" | "occurredAt">;

/** A line's sort values in a cursor: its id. */
export type HistorySortValues = [string];

// A history id fits a signed 64-bit integer; a larger one in a cursor is no cursor this API issued.
export const HISTORY_SORT_VALUES = z.tuple([
  z
    .string()
    .regex(/^\d{1,19}$/, { abort: true })
    .refine((id) => BigInt(id) <= MAX_HISTORY_ID),
]);

export interface HistoryPagesQuery {
  recordType: RecordType;
  recordIds: readonly string[];
  after: HistorySortValues | null;
  limit: number;
}

/** Which records' newest line adds one value to a list field, and the value. */
export interface NewestListAdditionQuery {
  recordType: RecordType;
  recordIds: readonly string[];
  field: string;
  value: string;
}

export interface HistoryPageQuery extends HistoryFieldFilter {
  recordType: RecordType;
  recordId: string;
  after: HistorySortValues | null;
  limit: number;
}

/**
 * Keeps the lines that change at least one of `changingAnyOf` and none of `changingNoneOf`; absent
 * lists keep every line. A name ending in `*` matches every field that starts with the rest. A
 * change to a field among `ignoring`, such as one the caller may not read, matches neither.
 */
export interface HistoryFieldFilter {
  changingAnyOf?: readonly string[];
  changingNoneOf?: readonly string[];
  ignoring?: readonly string[];
}

export function recordHistoryRepository(db: Orm | Tx): RecordHistoryRepository {
  const orm = () => ormOf(db);

  return {
    insert: async (lines) => {
      const inserted: HistoryLine[] = [];
      for (let start = 0; start < lines.length; start += INSERT_BATCH_SIZE) {
        const rows = await orm()
          .insert(recordHistory)
          .values(lines.slice(start, start + INSERT_BATCH_SIZE).map(toRow))
          .returning();
        inserted.push(...rows.map(toHistoryLine));
      }
      return inserted;
    },

    findPage: async ({
      recordType,
      recordId,
      after,
      limit,
      changingAnyOf,
      changingNoneOf,
      ignoring = [],
    }) => {
      const rows = await orm()
        .select()
        .from(recordHistory)
        .where(
          and(
            eq(recordHistory.recordType, recordType),
            eq(recordHistory.recordId, recordId),
            after ? lt(recordHistory.id, BigInt(after[0])) : undefined,
            changingAnyOf ? changesAnyOf(changingAnyOf, ignoring) : undefined,
            changingNoneOf ? not(changesAnyOf(changingNoneOf, ignoring)) : undefined,
          ),
        )
        .orderBy(desc(recordHistory.id))
        .limit(limit);
      return rows.map((row) => ({ node: toHistoryLine(row), values: [String(row.id)] }));
    },

    findPages: async ({ recordType, recordIds, after, limit }) => {
      const asked = orm()
        .select({ recordId: sql<string>`asked.record_id`.as("asked_record_id") })
        .from(sql`unnest(${sql.param([...recordIds])}::text[]) as asked(record_id)`)
        .as("asked");
      // Each record's newest lines from the index, stopping at its page, in one statement.
      const page = orm()
        .select()
        .from(recordHistory)
        .where(
          and(
            eq(recordHistory.recordType, recordType),
            eq(recordHistory.recordId, asked.recordId),
            after ? lt(recordHistory.id, BigInt(after[0])) : undefined,
          ),
        )
        .orderBy(desc(recordHistory.id))
        .limit(limit)
        .as("page");
      const rows = await orm().select().from(asked).crossJoinLateral(page).orderBy(desc(page.id));
      const pages = new Map<string, KeysetRow<HistoryLine, HistorySortValues>[]>();
      for (const { page: line } of rows) {
        const lines = pages.get(line.recordId) ?? [];
        lines.push({ node: toHistoryLine(line), values: [String(line.id)] });
        pages.set(line.recordId, lines);
      }
      return pages;
    },

    findNewestListAdditions: async ({ recordType, recordIds, field, value }) => {
      const asked = orm()
        .select({ recordId: sql<string>`asked.record_id`.as("asked_record_id") })
        .from(sql`unnest(${sql.param([...recordIds])}::text[]) as asked(record_id)`)
        .as("asked");
      // The newest line from the index that lists the value, in one statement for every record.
      const newest = orm()
        .select()
        .from(recordHistory)
        .where(
          and(
            eq(recordHistory.recordType, recordType),
            eq(recordHistory.recordId, asked.recordId),
            // The query builder cannot split a jsonb string list (RULE67); parameters only.
            sql`exists (
              select 1 from jsonb_array_elements(${recordHistory.changes}) as change
              where change ->> 'field' = ${field}
                and ${value} = any(string_to_array(change ->> 'newValue', ', '))
                and (change ->> 'oldValue' is null
                  or not (${value} = any(string_to_array(change ->> 'oldValue', ', '))))
            )`,
          ),
        )
        .orderBy(desc(recordHistory.id))
        .limit(1)
        .as("newest");
      const rows = await orm()
        .select()
        .from(asked)
        .crossJoinLateral(newest)
        .orderBy(desc(newest.id));
      return new Map(rows.map(({ newest: line }) => [line.recordId, toHistoryLine(line)]));
    },

    findCreators: async (recordType, recordIds) => {
      const rows = await orm()
        .selectDistinctOn([recordHistory.recordId], {
          recordId: recordHistory.recordId,
          authorKind: recordHistory.authorKind,
          authorId: recordHistory.authorId,
        })
        .from(recordHistory)
        .where(
          and(
            eq(recordHistory.recordType, recordType),
            inArray(recordHistory.recordId, [...recordIds]),
            eq(recordHistory.operation, "created"),
          ),
        )
        .orderBy(recordHistory.recordId, recordHistory.id);
      return new Map(
        rows.map((row) => [
          row.recordId,
          { kind: uppercase<AuthorKind>(row.authorKind), id: row.authorId },
        ]),
      );
    },

    holdsValue: async (recordType, field) => {
      const [row] = await orm()
        .select({ held: sql<boolean>`true` })
        .from(recordHistory)
        .where(
          and(
            eq(recordHistory.recordType, recordType),
            // A reason the field guards holds what an update said about it, as a value does.
            sql`exists (select 1 from jsonb_array_elements(${recordHistory.changes}) as change where (change ->> 'field' = ${field} and (change ->> 'oldValue' is not null or change ->> 'newValue' is not null)) or (${recordHistory.reason} is not null and change -> 'reasonGuard' @> to_jsonb(${field}::text)))`,
          ),
        )
        .limit(1);
      return row !== undefined;
    },

    deleteRecordType: async (recordType) => {
      const deleted = await orm()
        .delete(recordHistory)
        .where(eq(recordHistory.recordType, recordType))
        .returning({ id: recordHistory.id });
      return deleted.length;
    },

    readWatermark: () => readHistoryWatermark(orm()),

    readChangesSince: async (cutoff) => {
      if (cutoff === null) return { watermark: await readHistoryWatermark(orm()), changes: null };
      const { rows } = await orm().execute<ChangesRow>(changesSinceQuery(cutoff));
      return {
        watermark: BigInt(rows[0]!.watermark),
        changes: rows.flatMap((row) =>
          row.recordType === null
            ? []
            : [
                {
                  recordType: row.recordType,
                  created: row.created,
                  updated: row.updated,
                  deleted: row.deleted,
                  createdThenDeleted: row.createdThenDeleted,
                },
              ],
        ),
      };
    },
  };
}

const MAX_HISTORY_ID = 9_223_372_036_854_775_807n;

interface ChangesRow {
  [key: string]: unknown;
  watermark: string;
  recordType: string | null;
  created: number;
  updated: number;
  deleted: number;
  createdThenDeleted: number;
}

async function readHistoryWatermark(orm: Orm): Promise<bigint> {
  const { rows } = await orm.execute<{ watermark: string }>(
    sql`select coalesce(max(id), 0)::pg_catalog.text as watermark from ${recordHistory}`,
  );
  return BigInt(rows[0]!.watermark);
}

// One statement, so the watermark and the counts describe the same snapshot of history.
function changesSinceQuery(cutoff: bigint) {
  return sql`
    with watermark as (
      select coalesce(max(id), 0) as id from ${recordHistory}
    ),
    per_record as (
      select record_type,
        (array_agg(operation order by id))[1] as first_operation,
        (array_agg(operation order by id desc))[1] as last_operation
      from ${recordHistory}
      where id > ${cutoff.toString()}::pg_catalog.int8
      group by record_type, record_id
    ),
    per_type as (
      select record_type,
        count(*) filter (where first_operation = 'created' and last_operation <> 'deleted')::pg_catalog.int4 as created,
        count(*) filter (where first_operation <> 'created' and last_operation <> 'deleted')::pg_catalog.int4 as updated,
        count(*) filter (where first_operation <> 'created' and last_operation = 'deleted')::pg_catalog.int4 as deleted,
        count(*) filter (where first_operation = 'created' and last_operation = 'deleted')::pg_catalog.int4 as created_then_deleted
      from per_record
      group by record_type
    )
    select watermark.id::pg_catalog.text as watermark,
      per_type.record_type as "recordType", per_type.created, per_type.updated,
      per_type.deleted, per_type.created_then_deleted as "createdThenDeleted"
    from watermark left join per_type on true
    order by per_type.record_type`;
}

/** Rows per insert, well below Postgres's limit of 65,535 parameters. */
const INSERT_BATCH_SIZE = 1_000;

type HistoryRow = typeof recordHistory.$inferSelect;

// The query builder cannot look inside a jsonb array (RULE67); every name is a parameter.
function changesAnyOf(fields: readonly string[], ignoring: readonly string[]): SQL {
  if (fields.length === 0) return sql`false`;
  const matches = fields.map((field) =>
    field.endsWith("*")
      ? sql`starts_with(change ->> 'field', ${field.slice(0, -1)})`
      : sql`change ->> 'field' = ${field}`,
  );
  const ignored =
    ignoring.length > 0
      ? sql` and change ->> 'field' not in (${sql.join(
          ignoring.map((field) => sql`${field}`),
          sql`, `,
        )})`
      : sql``;
  return sql`exists (select 1 from jsonb_array_elements(${recordHistory.changes}) as change where (${sql.join(matches, sql` or `)})${ignored})`;
}

function toRow({ author, cause, operation, ...line }: NewHistoryLine) {
  return {
    ...line,
    operation: lowercase(operation),
    authorKind: lowercase(author.kind),
    authorId: author.id,
    causeKind: lowercase(cause.kind),
    causeRef: cause.ref,
  };
}

function toHistoryLine(row: HistoryRow): HistoryLine {
  const author: HistoryAuthor = { kind: uppercase<AuthorKind>(row.authorKind), id: row.authorId };
  const cause: HistoryCause = { kind: uppercase<CauseKind>(row.causeKind), ref: row.causeRef };
  return {
    id: String(row.id),
    recordType: row.recordType as RecordType,
    recordId: row.recordId,
    operation: uppercase<RecordOperation>(row.operation),
    occurredAt: row.occurredAt,
    author,
    cause,
    reason: row.reason,
    changes: row.changes,
  };
}

// Stored values are the snake-case form of their names (RULE54).
function lowercase<Value extends string>(value: Value): Lowercase<Value> {
  return value.toLowerCase() as Lowercase<Value>;
}

function uppercase<Value extends string>(value: Lowercase<Value>): Value {
  return value.toUpperCase() as Value;
}
