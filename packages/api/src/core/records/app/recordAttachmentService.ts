import { parseUuid, type Logger } from "@broccoli/sdk";
import {
  paginate,
  type Connection,
  type Orm,
  type PageArgs,
  type Transact,
  type Tx,
} from "@broccoli/sdk/db";
import type {
  HistoryLine,
  RecordAttachment,
  RecordAttachmentInput,
  RecordType,
  RecordTypeRegistry,
} from "@broccoli/sdk/records";
import type { SecurityContext } from "@broccoli/sdk/security";

import type { AgentConnectionService } from "../../agentAccess";
import type { FileStorageService, UploadedFile } from "../../files";
import { ATTACHMENT_SORT_VALUES, recordAttachmentRepository } from "../db";
import {
  canChange,
  canRead,
  CHANGE_REFUSAL,
  enabledRegistration,
  existingRecord,
  readableType,
  READ_REFUSAL,
  RECORD_NOT_FOUND,
  refuse,
  visibleAttachment,
  writableType,
  type AttachmentLookup,
} from "./recordAttachmentRights";
import { checkedUpload, deletion, storeAttachment } from "./recordAttachmentStore";
import { createRecordHistoryReaderService } from "./recordHistoryReaderService";
import { createRecordHistoryService } from "./recordHistoryService";

/** A page of a record's attachments when the caller asks for none: the product's default. */
const ATTACHMENT_PAGE_SIZE = 50;

/** The oldest-first order of a record's attachments, and the keyset of its cursor. */
const OLDEST_FIRST = {
  order: { field: "OLDEST", direction: "ASC" },
  keysetValues: { OLDEST: ATTACHMENT_SORT_VALUES },
} as const;

/** An attachment's bytes for a caller who may read its record. */
export interface AttachmentDownload {
  name: string;
  mimeType: string;
  content: Buffer;
}

/** The record attachment use cases: list, add, delete and download, each checked against the record. */
export interface RecordAttachmentService {
  /** One record's attachments, oldest first, one page at a time; refuses a caller who may not read it. */
  list(
    ctx: SecurityContext,
    recordType: RecordType,
    recordId: string,
    args: PageArgs,
  ): Promise<Connection<RecordAttachment>>;
  /** Each of these records' attachments the caller may read, by canonical id; inaccessible records are left out. */
  listMany(
    ctx: SecurityContext,
    recordType: RecordType,
    recordIds: readonly string[],
  ): Promise<Map<string, RecordAttachment[]>>;
  /** Adds a file the caller may change the record for; a history line keeps its name. */
  add(ctx: SecurityContext, input: RecordAttachmentInput): Promise<RecordAttachment>;
  /** Deletes an attachment the caller may change the record for, and returns the deletion's history line. */
  delete(ctx: SecurityContext, id: string): Promise<HistoryLine>;
  /** An attachment's bytes for a caller who may read its record; null for a missing, disabled or hidden one. */
  readDownload(ctx: SecurityContext, id: string): Promise<AttachmentDownload | null>;
  /** Adds as `ctx` in the caller's transaction, without a rights check: a demo part, never a person's request. */
  addTrusted(ctx: SecurityContext, tx: Tx, input: RecordAttachmentInput): Promise<RecordAttachment>;
  /** Deletes these records' attachments and bytes in the caller's transaction, without history: a module's reset. */
  deleteForRecords(tx: Tx, recordType: RecordType, recordIds: readonly string[]): Promise<void>;
}

/** The service's dependencies; the link dependencies are taken for the upload link's methods. */
export interface RecordAttachmentServiceDependencies {
  orm: Orm;
  registry: RecordTypeRegistry;
  transact: Transact;
  logger: Logger;
  files: Pick<FileStorageService, "storeFile" | "deleteFiles" | "readFile">;
  /** The connections an upload link is bound to. */
  connections: Pick<AgentConnectionService, "holdConnection">;
  /** Live's encryption key, from which the upload ticket key is derived. */
  uploadKey: () => Promise<string>;
  /** Now; tests pass their own. */
  clock?: () => Date;
}

export function createRecordAttachmentService(
  dependencies: RecordAttachmentServiceDependencies,
): RecordAttachmentService {
  const { orm, registry, transact, logger, files, clock = () => new Date() } = dependencies;
  const reader = createRecordHistoryReaderService(orm, registry);
  const history = createRecordHistoryService();
  const lookup: AttachmentLookup = { orm, registry, reader, logger };
  return {
    list: async (ctx, recordType, recordId, args) => {
      const registration = readableType(registry, recordType, logger);
      const canonicalId = registration.canonicalId(recordId);
      if (!canonicalId || !(await canRead(ctx, reader, recordType, canonicalId))) {
        throw refuse(logger, "FORBIDDEN", READ_REFUSAL, { recordType });
      }
      return paginate(
        { ...args, first: args.first ?? ATTACHMENT_PAGE_SIZE },
        {
          ...OLDEST_FIRST,
          fetch: ({ after, limit }) =>
            recordAttachmentRepository(orm).findPage({
              recordType,
              recordId: canonicalId,
              after,
              limit,
            }),
        },
      );
    },

    listMany: (ctx, recordType, recordIds) =>
      listMany(ctx, recordType, recordIds, { orm, registry, reader }),

    add: async (ctx, input) => {
      const registration = writableType(registry, input.recordType, logger);
      const recordId = await existingRecord(registration, input.recordType, input.recordId, logger);
      if (!(await canRead(ctx, reader, input.recordType, recordId))) {
        throw refuse(logger, "NOT_FOUND", RECORD_NOT_FOUND, { recordType: input.recordType });
      }
      if (!(await canChange(ctx, reader, input.recordType, recordId))) {
        throw refuse(logger, "FORBIDDEN", CHANGE_REFUSAL, {
          recordType: input.recordType,
          recordId,
        });
      }
      const uploaded = checkedOrRefused(input.name, input.bytes, logger);
      // Again after the content check, so a right lost while the bytes were read stores nothing.
      if (!(await canChange(ctx, reader, input.recordType, recordId))) {
        throw refuse(logger, "FORBIDDEN", CHANGE_REFUSAL, {
          recordType: input.recordType,
          recordId,
        });
      }
      const added = await transact((tx) =>
        storeAttachment({
          ctx,
          tx,
          recordType: input.recordType,
          recordId,
          bytes: input.bytes,
          uploaded,
          files,
          history,
          clock,
        }),
      );
      logger.info(addedForLog(added), "Record attachment added");
      return added;
    },

    delete: async (ctx, id) => {
      const attachment = await visibleAttachment(ctx, id, lookup);
      if (!(await canChange(ctx, reader, attachment.recordType, attachment.recordId))) {
        throw refuse(logger, "FORBIDDEN", CHANGE_REFUSAL, {
          attachmentId: attachment.id,
          recordType: attachment.recordType,
        });
      }
      const line = await transact(async (tx) => {
        const deleted = await recordAttachmentRepository(tx).deleteById(attachment.id);
        if (!deleted) {
          throw refuse(logger, "NOT_FOUND", "Attachment not found.", {
            attachmentId: attachment.id,
          });
        }
        await files.deleteFiles(tx, [deleted.fileId]);
        const [appended] = await history.append(ctx, tx, deletion(deleted));
        return appended!;
      });
      logger.info(
        {
          attachmentId: attachment.id,
          recordType: attachment.recordType,
          recordId: attachment.recordId,
        },
        "Record attachment deleted",
      );
      return line;
    },

    readDownload: async (ctx, id) => {
      const parsed = parseUuid(id);
      const attachment = parsed ? await recordAttachmentRepository(orm).findById(parsed) : null;
      if (!attachment || !enabledRegistration(registry, attachment.recordType)) {
        logger.warn({ reason: "NOT_FOUND", attachmentId: parsed }, "Record attachment refused");
        return null;
      }
      if (!(await canRead(ctx, reader, attachment.recordType, attachment.recordId))) {
        logger.warn(
          { reason: "NOT_FOUND", attachmentId: attachment.id, recordType: attachment.recordType },
          "Record attachment refused",
        );
        return null;
      }
      const file = await files.readFile(orm, attachment.fileId);
      if (!file) {
        logger.warn(
          { reason: "NOT_FOUND", attachmentId: attachment.id },
          "Record attachment refused",
        );
        return null;
      }
      return { name: attachment.name, mimeType: attachment.mimeType, content: file.content };
    },

    addTrusted: async (ctx, tx, input) => {
      const registration = writableType(registry, input.recordType, logger);
      const recordId = registration.canonicalId(input.recordId);
      if (!recordId) {
        throw refuse(logger, "NOT_FOUND", RECORD_NOT_FOUND, { recordType: input.recordType });
      }
      const uploaded = checkedOrRefused(input.name, input.bytes, logger);
      return storeAttachment({
        ctx,
        tx,
        recordType: input.recordType,
        recordId,
        bytes: input.bytes,
        uploaded,
        files,
        history,
        clock,
      });
    },

    deleteForRecords: async (tx, recordType, recordIds) => {
      const deleted = await recordAttachmentRepository(tx).deleteByRecords(recordType, recordIds);
      if (deleted.length > 0)
        await files.deleteFiles(
          tx,
          deleted.map(({ fileId }) => fileId),
        );
      logger.info(
        { recordType, count: deleted.length },
        "Record attachments deleted with their records",
      );
    },
  };
}

/** Each requested record's readable attachments, by canonical id, in one query for all of them. */
async function listMany(
  ctx: SecurityContext,
  recordType: RecordType,
  recordIds: readonly string[],
  { orm, registry, reader }: Pick<AttachmentLookup, "orm" | "registry" | "reader">,
): Promise<Map<string, RecordAttachment[]>> {
  const registration = enabledRegistration(registry, recordType);
  if (!registration) return new Map();
  const canonical = [...new Set(recordIds.flatMap((id) => registration.canonicalId(id) ?? []))];
  const [readable, records] = await Promise.all([
    reader.filterReadable(ctx, recordType, canonical),
    registration.loadRecords(canonical),
  ]);
  const visible = canonical.filter((id) => readable.includes(id) && records.has(id));
  const stored = await recordAttachmentRepository(orm).findByRecords(recordType, visible);
  const byRecord = new Map(visible.map((id) => [id, [] as RecordAttachment[]]));
  for (const attachment of stored) byRecord.get(attachment.recordId)?.push(attachment);
  return byRecord;
}

/** The upload's owned name and type, or its refusal; an invalid file logs no name (RULE31). */
function checkedOrRefused(name: string, bytes: Buffer, logger: Logger): UploadedFile {
  try {
    return checkedUpload(name, bytes);
  } catch (error) {
    logger.warn({ reason: "INVALID_INPUT", field: "file" }, "Record attachment refused");
    throw error;
  }
}

/** The identifiers of an added attachment for the log; never its name or content (RULE31). */
function addedForLog(attachment: RecordAttachment) {
  return {
    attachmentId: attachment.id,
    recordType: attachment.recordType,
    recordId: attachment.recordId,
    sizeBytes: attachment.sizeBytes,
    mimeType: attachment.mimeType,
  };
}
