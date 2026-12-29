import { and, count, desc, eq, lt } from "drizzle-orm";
import { z } from "zod";

import { anyOf, type KeysetRow, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { RecordExportInputValues } from "@getbroccoli/sdk/records";

import { exportRecords, exports } from "./recordExportsTable";

/** An export as it was made; the records are read apart, as a list needs only their number. */
export interface StoredRecordExport {
  id: string;
  /** The format's name. */
  format: string;
  inputs: RecordExportInputValues;
  createdBy: string;
  createdAt: Date;
}

/** An export in a list, with how many records it held. */
export interface PastRecordExport extends StoredRecordExport {
  recordCount: number;
}

/** An export's sort values in a cursor: its id, which sorts by time. */
export type RecordExportSortValues = [string];
export const RECORD_EXPORT_SORT_VALUES = z.tuple([z.uuid()]);

/** The exports people made, and which records each held. */
export interface RecordExportRepository {
  insert: (
    exported: Pick<StoredRecordExport, "format" | "inputs" | "createdBy">,
    recordIds: readonly string[],
  ) => Promise<void>;
  /** The records among these an earlier export in the same format held. */
  findExported: (format: string, recordIds: readonly string[]) => Promise<Set<string>>;
  find: (id: string) => Promise<StoredRecordExport | null>;
  /** The records the export held, in its file's order. */
  findRecordIds: (exportId: string) => Promise<string[]>;
  /** Up to `limit` exports in these formats, newest first, older than the export `after`. */
  findPage: (
    formats: readonly string[],
    page: { after: RecordExportSortValues | null; limit: number },
  ) => Promise<KeysetRow<PastRecordExport, RecordExportSortValues>[]>;
  deleteAll: () => Promise<void>;
}

const STORED_EXPORT = {
  id: exports.id,
  format: exports.export,
  inputs: exports.inputs,
  createdBy: exports.createdBy,
  createdAt: exports.createdAt,
};

export function recordExportRepository(db: Orm | Tx): RecordExportRepository {
  const orm = () => ormOf(db);
  return {
    async insert({ format, inputs, createdBy }, recordIds) {
      const [row] = await orm()
        .insert(exports)
        .values({ export: format, inputs, createdBy })
        .returning({ id: exports.id });
      const exportId = row!.id;
      await orm()
        .insert(exportRecords)
        .values(recordIds.map((recordId, position) => ({ exportId, recordId, position })));
    },
    async findExported(format, recordIds) {
      if (recordIds.length === 0) return new Set();
      const rows = await orm()
        .selectDistinct({ recordId: exportRecords.recordId })
        .from(exportRecords)
        .innerJoin(exports, eq(exports.id, exportRecords.exportId))
        .where(and(eq(exports.export, format), anyOf(exportRecords.recordId, recordIds)));
      return new Set(rows.map(({ recordId }) => recordId));
    },
    async find(id) {
      const [row] = await orm().select(STORED_EXPORT).from(exports).where(eq(exports.id, id));
      return row ?? null;
    },
    async findRecordIds(exportId) {
      const rows = await orm()
        .select({ recordId: exportRecords.recordId })
        .from(exportRecords)
        .where(eq(exportRecords.exportId, exportId))
        .orderBy(exportRecords.position);
      return rows.map(({ recordId }) => recordId);
    },
    async findPage(formats, { after, limit }) {
      const rows = await orm()
        .select({ ...STORED_EXPORT, recordCount: count(exportRecords.recordId) })
        .from(exports)
        .leftJoin(exportRecords, eq(exportRecords.exportId, exports.id))
        .where(and(anyOf(exports.export, formats), after ? lt(exports.id, after[0]) : undefined))
        .groupBy(exports.id)
        .orderBy(desc(exports.id))
        .limit(limit);
      return rows.map((node) => ({ node, values: [node.id] }));
    },
    async deleteAll() {
      await orm().delete(exports);
    },
  };
}
