import { count } from "drizzle-orm";
import { and, eq, inArray, ormOf, sql, type Orm, type Tx } from "@getbroccoli/sdk/db";
import type { RecordType } from "@getbroccoli/sdk/records";

import { labelOrder, type StoredLabel } from "./labelRepository";
import { labels, recordLabels } from "./labelTable";

export interface RecordLabelRepository {
  list(recordType: RecordType, recordIds: readonly string[]): Promise<Map<string, StoredLabel[]>>;
  countByLabel(): Promise<Map<string, number>>;
  lock(recordType: RecordType, recordId: string): Promise<void>;
  add(recordType: RecordType, recordId: string, labelIds: readonly string[]): Promise<void>;
  remove(recordType: RecordType, recordId: string, labelIds: readonly string[]): Promise<void>;
  deleteRecords(
    recordType: RecordType,
    recordIds: readonly string[],
  ): Promise<{ recordId: string }[]>;
}

export function recordLabelRepository(database: Orm | Tx): RecordLabelRepository {
  const db = ormOf(database);
  return {
    list: async (recordType, recordIds) => {
      if (!recordIds.length) return new Map();
      const rows = await db
        .select({ recordId: recordLabels.recordId, label: labels })
        .from(recordLabels)
        .innerJoin(labels, eq(labels.id, recordLabels.labelId))
        .where(
          and(
            eq(recordLabels.recordType, recordType),
            inArray(recordLabels.recordId, [...recordIds]),
          ),
        )
        .orderBy(labelOrder);
      const byId = new Map<string, StoredLabel[]>(recordIds.map((id) => [id, []]));
      for (const { recordId, label } of rows) byId.get(recordId)!.push(label);
      return byId;
    },
    countByLabel: async () => {
      const rows = await db
        .select({ id: recordLabels.labelId, count: count() })
        .from(recordLabels)
        .groupBy(recordLabels.labelId);
      return new Map(rows.map(({ id, count }) => [id, count]));
    },
    lock: async (recordType, recordId) => {
      // There may be no link to lock yet. Serialize replacements and removal for this record.
      const key = JSON.stringify(["record_labels", recordType, recordId]);
      await db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
    },
    add: async (recordType, recordId, labelIds) => {
      if (!labelIds.length) return;
      await db
        .insert(recordLabels)
        .values(labelIds.map((labelId) => ({ recordType, recordId, labelId })));
    },
    remove: async (recordType, recordId, labelIds) => {
      if (!labelIds.length) return;
      await db
        .delete(recordLabels)
        .where(
          and(
            eq(recordLabels.recordType, recordType),
            eq(recordLabels.recordId, recordId),
            inArray(recordLabels.labelId, [...labelIds]),
          ),
        );
    },
    deleteRecords: (recordType, recordIds) =>
      db
        .delete(recordLabels)
        .where(
          and(
            eq(recordLabels.recordType, recordType),
            inArray(recordLabels.recordId, [...recordIds]),
          ),
        )
        .returning({ recordId: recordLabels.recordId }),
  };
}
