import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { RecordValue, SecurityContext, Subject } from "@getbroccoli/sdk/security";
import type { Connection, PageArgs } from "@getbroccoli/sdk/db";
import {
  authorOf,
  type CauseKind,
  type FieldChange,
  type HistoryAppend,
  type HistoryLine,
  type RecordOperation,
  type RecordType,
} from "@getbroccoli/sdk/records";

import { paginate } from "@getbroccoli/sdk/db";
import {
  HISTORY_SORT_VALUES,
  type HistoryFieldFilter,
  type HistoryValueLimit,
  type NewestListAdditionQuery,
  type RecordHistoryRepository,
  type RecordTypeChanges,
  recordHistoryRepository,
} from "../db";

/** Writes and raw reads of record history, in the caller's `db` or `tx`; the caller authorizes them. */
export interface RecordHistoryService {
  /**
   * Appends one history line per record in `tx`, made by the author of `ctx`, and publishes one
   * `records.changed` per line. Returns the lines in the order of `append.records`.
   */
  append: (
    ctx: SecurityContext,
    tx: Tx,
    append: HistoryAppend & { checkedDelete?: true; deletedRecordAccess?: DeletedRecordAccess },
  ) => Promise<HistoryLine[]>;
  /**
   * Appends someone's direct edit of these records: only the changes whose value differs, and
   * no line for a record left without one, so a write that changes nothing appends nothing.
   */
  appendEdits: (
    ctx: SecurityContext,
    tx: Tx,
    recordType: RecordType,
    operation: RecordOperation,
    records: readonly { recordId: string; changes: readonly FieldChange[] }[],
  ) => Promise<void>;
  /** One record's history, newest first, one page at a time, only the lines its field filter keeps. */
  read: (
    db: Orm | Tx,
    recordType: RecordType,
    recordId: string,
    args: HistoryPageArgs,
  ) => Promise<Connection<HistoryLine>>;
  /** Each of these records' history, newest first, one page each with the same arguments, by id; one query. */
  readPages: (
    db: Orm | Tx,
    recordType: RecordType,
    recordIds: readonly string[],
    args: PageArgs & HistoryValueLimit,
  ) => Promise<Map<string, Connection<HistoryLine>>>;
  /**
   * Each of these records' newest line that added `value` to the ", "-joined list in `field`, whose
   * old value did not list it, by record id, in one query; records without one are left out.
   */
  readNewestListAdditions: (
    db: Orm | Tx,
    query: NewestListAdditionQuery,
  ) => Promise<Map<string, HistoryLine>>;
  /** Whether a line of the record type gives the field a value, old or new, or has a reason it guards, in `db` or `tx`. */
  holdsValue: (db: Orm | Tx, recordType: RecordType, field: string) => Promise<boolean>;
  /**
   * Deletes every history line of one record type in `tx`, without publishing; returns how many.
   * Only a deliberate reset calls it, such as leaving the demo, never an ordinary removal.
   */
  purge: (tx: Tx, recordType: RecordType) => Promise<number>;
  /** The newest history line's id, or zero when history is empty; it marks the confirmed changes. */
  readWatermark: (db: Orm | Tx) => Promise<bigint>;
  /**
   * The watermark and each record type's changes since a cutoff, read together so they match.
   * Without a cutoff the changes are unknown.
   */
  readChangesSince: (
    db: Orm | Tx,
    cutoff: bigint | null,
  ) => Promise<{ watermark: bigint; changes: RecordTypeChanges[] | null }>;
}

export type { RecordTypeChanges };

const NEWEST_FIRST = {
  order: { field: "NEWEST", direction: "DESC" },
  keysetValues: { NEWEST: HISTORY_SORT_VALUES },
} as const;

/** A history page's arguments: the page, and which lines by the fields they change. */
export type HistoryPageArgs = PageArgs & HistoryFieldFilter & HistoryValueLimit;

/** A change to one record, published once its transaction commits. */
export interface RecordChanged {
  historyId: string;
  recordType: RecordType;
  recordId: string;
  operation: RecordOperation;
  /** The fields that changed, without one the line keeps only to say what it is about. */
  fields: string[];
  causeKind: CauseKind;
  causeRef: string | null;
  checkedDelete?: true;
  /** Internal read-authorization facts captured under the row lock before deletion. */
  deletedRecordAccess?: DeletedRecordAccess;
}

type DeletedRecordAccess = { subject: Subject; record: RecordValue };

declare module "@getbroccoli/sdk/events" {
  interface DomainEvents {
    "records.changed": RecordChanged;
  }
}

/** An entry with one value and one name on both sides only names what the line is about; without names it may be a change whose values stay out of history. */
function isChanged({ oldValue, newValue, oldLabel, newLabel }: FieldChange): boolean {
  return oldValue !== newValue || oldLabel !== newLabel || !newLabel;
}

export function createRecordHistoryService(): RecordHistoryService {
  const append: RecordHistoryService["append"] = async (
    ctx,
    tx,
    { recordType, operation, cause, reason = null, records, checkedDelete, deletedRecordAccess },
  ) => {
    const author = authorOf(ctx);
    const lines = await recordHistoryRepository(tx).insert(
      records.map(({ recordId, changes, cause: own = cause }) => ({
        recordType,
        recordId,
        operation,
        author,
        cause: { kind: own.kind, ref: own.ref ?? null },
        reason,
        changes,
      })),
    );
    for (const line of lines) {
      tx.publish("records.changed", {
        historyId: line.id,
        recordType,
        recordId: line.recordId,
        operation,
        fields: line.changes.filter(isChanged).map(({ field }) => field),
        causeKind: line.cause.kind,
        causeRef: line.cause.ref,
        ...(checkedDelete && { checkedDelete }),
        ...(operation === "DELETED" && deletedRecordAccess && { deletedRecordAccess }),
      });
    }
    return lines;
  };
  return {
    append,
    async appendEdits(ctx, tx, recordType, operation, records) {
      const edited = records
        .map(({ recordId, changes }) => ({
          recordId,
          changes: changes.filter(({ oldValue, newValue }) => oldValue !== newValue),
        }))
        .filter(({ changes }) => changes.length > 0);
      if (edited.length === 0) return;
      await append(ctx, tx, {
        recordType,
        operation,
        cause: { kind: "EDITED_DIRECTLY" },
        records: edited,
      });
    },
    read: async (
      db,
      recordType,
      recordId,
      { changingAnyOf, changingNoneOf, ignoring, only, ...page },
    ) =>
      paginate(page, {
        ...NEWEST_FIRST,
        fetch: ({ after, limit }) =>
          recordHistoryRepository(db).findPage({
            recordType,
            recordId,
            after,
            limit,
            changingAnyOf,
            changingNoneOf,
            ignoring,
            only,
          }),
      }),
    readPages: async (db, recordType, recordIds, { only, ...page }) => {
      // Every page asks for the same rows, so the first fetch reads them for all.
      let rows: ReturnType<RecordHistoryRepository["findPages"]> | undefined;
      const pages = await Promise.all(
        recordIds.map(async (recordId) => {
          const connection = await paginate(page, {
            ...NEWEST_FIRST,
            fetch: async ({ after, limit }) => {
              rows ??= recordHistoryRepository(db).findPages({
                recordType,
                recordIds,
                after,
                limit,
                only,
              });
              return (await rows).get(recordId) ?? [];
            },
          });
          return [recordId, connection] as const;
        }),
      );
      return new Map(pages);
    },
    readNewestListAdditions: (db, query) =>
      recordHistoryRepository(db).findNewestListAdditions(query),
    holdsValue: (db, recordType, field) =>
      recordHistoryRepository(db).holdsValue(recordType, field),
    purge: (tx, recordType) => recordHistoryRepository(tx).deleteRecordType(recordType),
    readWatermark: (db) => recordHistoryRepository(db).readWatermark(),
    readChangesSince: (db, cutoff) => recordHistoryRepository(db).readChangesSince(cutoff),
  };
}
