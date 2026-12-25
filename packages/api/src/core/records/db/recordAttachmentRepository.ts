import { and, asc, eq, gt, gte, inArray, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { KeysetRow } from "@getbroccoli/sdk/db";
import type {
  AuthorKind,
  HistoryAuthor,
  RecordAttachment,
  RecordType,
} from "@getbroccoli/sdk/records";

import { recordAttachmentUrl } from "../domain";
import { recordAttachments } from "./recordAttachmentsTable";

/** Record attachments stored in Postgres; a row leaves with its file, and never changes. */
export interface RecordAttachmentRepository {
  /** Inserts the attachment and returns it with its file id. */
  insert(attachment: NewRecordAttachment): Promise<StoredRecordAttachment>;
  /** Up to `limit` of one record's attachments, oldest first, after the attachment `after`. */
  findPage(
    query: RecordAttachmentPageQuery,
  ): Promise<KeysetRow<RecordAttachment, AttachmentSortValues>[]>;
  /** Each of these records' attachments, oldest first, in one query. */
  findByRecords(
    recordType: RecordType,
    recordIds: readonly string[],
  ): Promise<StoredRecordAttachment[]>;
  /** Each file of these records with every file of another record of its type that has its hash. */
  findSameFiles(
    recordType: RecordType,
    recordIds: readonly string[],
  ): Promise<{ file: AttachmentAge; other: AttachmentAge }[]>;
  /** Matches the requested attachments belonging to this record. */
  findForRecordByIds(
    recordType: RecordType,
    recordId: string,
    ids: readonly string[],
  ): Promise<StoredRecordAttachment[]>;
  /** The attachment with this id, or null. */
  findById(id: string): Promise<StoredRecordAttachment | null>;
  /** The ids of this type's records that have attachments, each once. */
  findRecordIds(recordType: RecordType): Promise<string[]>;
  /** Deletes the attachment and returns it, or null when it is already gone. */
  deleteById(id: string): Promise<StoredRecordAttachment | null>;
  /** Deletes these records' attachments and returns them, for deleting their files too. */
  deleteByRecords(
    recordType: RecordType,
    recordIds: readonly string[],
  ): Promise<StoredRecordAttachment[]>;
}

/** An attachment to insert, with its file and its author as history stores one. */
export interface NewRecordAttachment {
  recordType: RecordType;
  recordId: string;
  fileId: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  sha256: string;
  addedBy: HistoryAuthor;
  addedAt: Date;
}

/** An attachment as the repository reads it: it also names the file whose bytes it owns. */
export interface StoredRecordAttachment extends RecordAttachment {
  fileId: string;
}

/** Whose attachment it is and since when: what decides who may see it. */
export type AttachmentAge = Pick<StoredRecordAttachment, "recordId" | "addedAt">;

/** An attachment's sort values in a cursor: its id. */
export type AttachmentSortValues = [string];

/** A cursor names an attachment id and nothing else, so one this API did not issue is refused. */
export const ATTACHMENT_SORT_VALUES = z.tuple([z.uuid()]);

export interface RecordAttachmentPageQuery {
  recordType: RecordType;
  recordId: string;
  /** Leaves out attachments added before it. */
  since?: Date;
  after: AttachmentSortValues | null;
  limit: number;
}

export function recordAttachmentRepository(db: Orm | Tx): RecordAttachmentRepository {
  const orm = () => ormOf(db);

  return {
    insert: async (attachment) => {
      const [row] = await orm()
        .insert(recordAttachments)
        .values({
          recordType: attachment.recordType,
          recordId: attachment.recordId,
          fileId: attachment.fileId,
          name: attachment.name,
          sizeBytes: attachment.sizeBytes,
          mimeType: attachment.mimeType,
          sha256: attachment.sha256,
          addedByKind: lowercase(attachment.addedBy.kind),
          addedById: attachment.addedBy.id,
          addedAt: attachment.addedAt,
        })
        .returning();
      return toStored(row!);
    },

    findPage: async ({ recordType, recordId, since, after, limit }) => {
      const rows = await orm()
        .select()
        .from(recordAttachments)
        .where(
          and(
            eq(recordAttachments.recordType, recordType),
            eq(recordAttachments.recordId, recordId),
            since ? gte(recordAttachments.addedAt, since) : undefined,
            after ? gt(recordAttachments.id, after[0]) : undefined,
          ),
        )
        .orderBy(asc(recordAttachments.id))
        .limit(limit);
      return rows.map((row) => ({
        node: toStored(row),
        values: [row.id] as AttachmentSortValues,
      }));
    },

    findByRecords: async (recordType, recordIds) => {
      if (recordIds.length === 0) return [];
      const rows = await orm()
        .select()
        .from(recordAttachments)
        .where(
          and(
            eq(recordAttachments.recordType, recordType),
            inArray(recordAttachments.recordId, [...recordIds]),
          ),
        )
        .orderBy(asc(recordAttachments.id));
      return rows.map(toStored);
    },

    findSameFiles: async (recordType, recordIds) => {
      if (recordIds.length === 0) return [];
      const other = alias(recordAttachments, "other");
      return orm()
        .select({
          file: { recordId: recordAttachments.recordId, addedAt: recordAttachments.addedAt },
          other: { recordId: other.recordId, addedAt: other.addedAt },
        })
        .from(recordAttachments)
        .innerJoin(
          other,
          and(
            eq(other.sha256, recordAttachments.sha256),
            eq(other.recordType, recordAttachments.recordType),
            ne(other.recordId, recordAttachments.recordId),
          ),
        )
        .where(
          and(
            eq(recordAttachments.recordType, recordType),
            inArray(recordAttachments.recordId, [...recordIds]),
          ),
        )
        .orderBy(asc(recordAttachments.recordId), asc(other.recordId));
    },

    findForRecordByIds: async (recordType, recordId, ids) => {
      if (ids.length === 0) return [];
      const rows = await orm()
        .select()
        .from(recordAttachments)
        .where(
          and(
            eq(recordAttachments.recordType, recordType),
            eq(recordAttachments.recordId, recordId),
            inArray(recordAttachments.id, [...ids]),
          ),
        );
      return rows.map(toStored);
    },

    findById: async (id) => {
      const [row] = await orm()
        .select()
        .from(recordAttachments)
        .where(eq(recordAttachments.id, id));
      return row ? toStored(row) : null;
    },

    findRecordIds: async (recordType) => {
      const rows = await orm()
        .selectDistinct({ recordId: recordAttachments.recordId })
        .from(recordAttachments)
        .where(eq(recordAttachments.recordType, recordType));
      return rows.map(({ recordId }) => recordId);
    },

    deleteById: async (id) => {
      const [row] = await orm()
        .delete(recordAttachments)
        .where(eq(recordAttachments.id, id))
        .returning();
      return row ? toStored(row) : null;
    },

    deleteByRecords: async (recordType, recordIds) => {
      if (recordIds.length === 0) return [];
      const rows = await orm()
        .delete(recordAttachments)
        .where(
          and(
            eq(recordAttachments.recordType, recordType),
            inArray(recordAttachments.recordId, [...recordIds]),
          ),
        )
        .returning();
      return rows.map(toStored);
    },
  };
}

type RecordAttachmentRow = typeof recordAttachments.$inferSelect;

// The public shape, with the name and type Broccoli chose, never the uploader's.
function toStored(row: RecordAttachmentRow): StoredRecordAttachment {
  return {
    id: row.id,
    recordType: row.recordType as RecordType,
    recordId: row.recordId,
    name: row.name,
    sizeBytes: row.sizeBytes,
    mimeType: row.mimeType,
    sha256: row.sha256,
    addedBy: { kind: uppercase<AuthorKind>(row.addedByKind), id: row.addedById },
    addedAt: row.addedAt,
    url: recordAttachmentUrl(row.id),
    fileId: row.fileId,
  };
}

// Stored values are the snake-case form of their names (RULE54).
function lowercase<Value extends string>(value: Value): Lowercase<Value> {
  return value.toLowerCase() as Lowercase<Value>;
}

function uppercase<Value extends string>(value: Lowercase<Value>): Value {
  return value.toUpperCase() as Value;
}
