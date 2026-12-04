import type { Orm, Tx } from "@broccoli/sdk/db";
import type { SecurityContext } from "@broccoli/sdk/security";
import type { Connection, PageArgs } from "@broccoli/sdk/db";
import {
  authorOf,
  type CauseKind,
  type HistoryAppend,
  type HistoryLine,
  type RecordOperation,
  type RecordType,
} from "@broccoli/sdk/records";

import { paginate } from "@broccoli/sdk/db";
import { HISTORY_SORT_VALUES, type HistoryFieldFilter, recordHistoryRepository } from "../db";

/** Writes and raw reads of record history, in the caller's `db` or `tx`; the caller authorizes them. */
export interface RecordHistoryService {
  /**
   * Appends one history line per record in `tx`, made by the author of `ctx`, and publishes one
   * `records.changed` per line. Returns the lines in the order of `append.records`.
   */
  append: (ctx: SecurityContext, tx: Tx, append: HistoryAppend) => Promise<HistoryLine[]>;
  /** One record's history, newest first, one page at a time, only the lines its field filter keeps. */
  read: (
    db: Orm | Tx,
    recordType: RecordType,
    recordId: string,
    args: HistoryPageArgs,
  ) => Promise<Connection<HistoryLine>>;
  /** Whether a line of the record type gives the field a value, old or new, or has a reason it guards, in `db` or `tx`. */
  holdsValue: (db: Orm | Tx, recordType: RecordType, field: string) => Promise<boolean>;
  /**
   * Deletes every history line of one record type in `tx`, without publishing; returns how many.
   * Only a deliberate reset calls it, such as leaving the demo, never an ordinary removal.
   */
  purge: (tx: Tx, recordType: RecordType) => Promise<number>;
}

/** A history page's arguments: the page, and which lines by the fields they change. */
export type HistoryPageArgs = PageArgs & HistoryFieldFilter;

/** A change to one record, published once its transaction commits; it carries field keys, never values. */
export interface RecordChanged {
  historyId: string;
  recordType: RecordType;
  recordId: string;
  operation: RecordOperation;
  fields: string[];
  causeKind: CauseKind;
  causeRef: string | null;
}

declare module "@broccoli/sdk/events" {
  interface DomainEvents {
    "records.changed": RecordChanged;
  }
}

export function createRecordHistoryService(): RecordHistoryService {
  return {
    async append(ctx, tx, { recordType, operation, cause, reason = null, records }) {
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
          fields: line.changes.map(({ field }) => field),
          causeKind: line.cause.kind,
          causeRef: line.cause.ref,
        });
      }
      return lines;
    },
    read: async (db, recordType, recordId, { changingAnyOf, changingNoneOf, ignoring, ...page }) =>
      paginate(page, {
        order: { field: "NEWEST", direction: "DESC" },
        keysetValues: { NEWEST: HISTORY_SORT_VALUES },
        fetch: ({ after, limit }) =>
          recordHistoryRepository(db).findPage({
            recordType,
            recordId,
            after,
            limit,
            changingAnyOf,
            changingNoneOf,
            ignoring,
          }),
      }),
    holdsValue: (db, recordType, field) =>
      recordHistoryRepository(db).holdsValue(recordType, field),
    purge: (tx, recordType) => recordHistoryRepository(tx).deleteRecordType(recordType),
  };
}
