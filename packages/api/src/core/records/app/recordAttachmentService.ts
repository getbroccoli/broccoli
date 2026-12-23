import { invalidInput, parseUuid } from "@getbroccoli/sdk";
import { paginate, type Connection, type PageArgs, type Tx } from "@getbroccoli/sdk/db";
import type {
  HistoryLine,
  RecordAttachment,
  RecordAttachmentInput,
  Records,
  RecordType,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { FileStorageService } from "../../files";
import { ATTACHMENT_SORT_VALUES, recordAttachmentRepository } from "../db";
import { recordRefusalDetails, registrationOf } from "../domain";
import {
  createRecordAttachmentLinkService,
  type RecordAttachmentLinkDependencies,
  type RecordAttachmentLinkService,
} from "./recordAttachmentLinkService";
import {
  canChange as canChangeRecord,
  canRead,
  CHANGE_REFUSAL,
  checkedAttachmentTarget,
  enabledRegistration,
  readableType,
  requireLockedAttachmentChange,
  READ_REFUSAL,
  RECORD_NOT_FOUND,
  refuse,
  visibleAttachment,
  writableType,
  type AttachmentLookup,
} from "./recordAttachmentRights";
import {
  attachmentForLog,
  checkedOrRefused,
  deletion,
  storeAttachment,
  storeOnCheckedRecord,
} from "./recordAttachmentStore";
import { createRecordHistoryReaderService } from "./recordHistoryReaderService";
import { createRecordHistoryService } from "./recordHistoryService";

/** A page of a record's attachments when the caller asks for none: the product's default. */
const ATTACHMENT_PAGE_SIZE = 50;

/** How many records one clean-up step loads. */
const LEFTOVER_BATCH_SIZE = 1_000;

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
export interface RecordAttachmentService extends RecordAttachmentLinkService {
  /** One record's attachments, oldest first, one page at a time; refuses a caller who may not read it. */
  list(
    ctx: SecurityContext,
    recordType: RecordType,
    recordId: string,
    args: PageArgs,
  ): Promise<Connection<RecordAttachment>>;
  /** The requested attachments on a record the caller may read. Missing ids are omitted. */
  readByIds(
    ctx: SecurityContext,
    recordType: RecordType,
    recordId: string,
    ids: readonly string[],
  ): Promise<RecordAttachment[]>;
  /** Each of these records' attachments the caller may read, by canonical id; inaccessible records are left out. */
  listMany(
    ctx: SecurityContext,
    recordType: RecordType,
    recordIds: readonly string[],
  ): Promise<Map<string, RecordAttachment[]>>;
  /** Adds a file the caller may change the record for; a history line keeps its name. */
  add(ctx: SecurityContext, input: RecordAttachmentInput): Promise<RecordAttachment>;
  /**
   * The checks an add must pass before its body is read: the record exists, the caller may read it
   * and may change it. An unreadable record answers NOT_FOUND; a read-only one FORBIDDEN.
   */
  authorizeAdd(ctx: SecurityContext, recordType: RecordType, recordId: string): Promise<void>;
  /** True when the caller may add and delete a record's attachments; FORBIDDEN when they may not read it. */
  canChange(ctx: SecurityContext, recordType: RecordType, recordId: string): Promise<boolean>;
  /** Deletes an attachment the caller may change the record for, and returns the deletion's history line. */
  delete(ctx: SecurityContext, id: string): Promise<HistoryLine>;
  /** An attachment's bytes for a caller who may read its record; null for a missing, disabled or hidden one. */
  readDownload(ctx: SecurityContext, id: string): Promise<AttachmentDownload | null>;
  /** Adds as `ctx` in the caller's transaction, without a rights check: a demo part, never a person's request. */
  addTrusted(ctx: SecurityContext, tx: Tx, input: RecordAttachmentInput): Promise<RecordAttachment>;
  /** Deletes these records' attachments and bytes in the caller's transaction, without history: a module's reset. */
  deleteForRecords(tx: Tx, recordType: RecordType, recordIds: readonly string[]): Promise<void>;
  /**
   * Deletes the attachments and bytes of records that no longer exist, such as the expenses that
   * leave with a deleted person. A type nobody registers now, as when its module is off, keeps its own.
   */
  deleteLeftovers(): Promise<void>;
}

/** The service's dependencies; the link dependencies are taken for the upload link's methods. */
export type RecordAttachmentServiceDependencies = RecordAttachmentLinkDependencies & {
  files: Pick<FileStorageService, "storeFile" | "deleteFiles" | "readFile">;
  securityForWrite: Records["securityForWrite"];
};

export function createRecordAttachmentService(
  dependencies: RecordAttachmentServiceDependencies,
): RecordAttachmentService {
  const { orm, registry, transact, logger, files, securityForWrite } = dependencies;
  const { clock = () => new Date() } = dependencies;
  const reader = createRecordHistoryReaderService(orm, registry);
  const history = createRecordHistoryService();
  const lookup: AttachmentLookup = { orm, registry, reader, logger };
  const link = createRecordAttachmentLinkService({ ...dependencies, logger, clock });
  const requireReadableRecord = async (ctx: SecurityContext, type: RecordType, id: string) => {
    const registration = readableType(registry, type, logger);
    const canonicalId = registration.canonicalId(id);
    if (!canonicalId || !(await canRead(ctx, reader, type, canonicalId))) {
      throw refuse(logger, "FORBIDDEN", READ_REFUSAL, {
        recordType: type,
        ...(await recordRefusalDetails(registration, canonicalId ?? undefined, "read")),
      });
    }
    return canonicalId;
  };
  const deleteForRecords: RecordAttachmentService["deleteForRecords"] = async (
    tx,
    recordType,
    recordIds,
  ) => {
    const registration = registrationOf(registry, recordType);
    const canonicalIds = registration
      ? [...new Set(recordIds.flatMap((id) => registration.canonicalId(id) ?? []))]
      : [];
    const deleted =
      canonicalIds.length > 0
        ? await recordAttachmentRepository(tx).deleteByRecords(recordType, canonicalIds)
        : [];
    if (deleted.length > 0)
      await files.deleteFiles(
        tx,
        deleted.map(({ fileId }) => fileId),
      );
    logger.info(
      { recordType, count: deleted.length },
      "Record attachments deleted with their records",
    );
  };
  return {
    ...link,
    list: async (ctx, recordType, recordId, args) => {
      const canonicalId = await requireReadableRecord(ctx, recordType, recordId);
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

    readByIds: async (ctx, recordType, recordId, ids) => {
      // One bounded lookup covers every reference that fits a 20,000-character Markdown field.
      if (ids.length > 1_000) throw invalidInput([{ field: "ids", code: "too_many" }]);
      const canonicalId = await requireReadableRecord(ctx, recordType, recordId);
      const parsed = [...new Set(ids.flatMap((id) => parseUuid(id) ?? []))];
      return recordAttachmentRepository(orm).findForRecordByIds(recordType, canonicalId, parsed);
    },

    listMany: (ctx, recordType, recordIds) =>
      listMany(ctx, recordType, recordIds, { orm, registry, reader }),

    add: async (ctx, input) => {
      const added = await storeOnCheckedRecord(
        () => checkedAttachmentTarget(ctx, input, lookup, { forStore: true }),
        (target) => {
          const uploaded = checkedOrRefused(input.name, input.bytes, logger);
          return transact((tx) =>
            storeAttachment({
              ...target,
              ctx,
              tx,
              bytes: input.bytes,
              uploaded,
              files,
              history,
              clock,
              logger,
            }),
          );
        },
        logger,
      );
      logger.info(attachmentForLog(added), "Record attachment added");
      return added;
    },

    authorizeAdd: async (ctx, recordType, recordId) => {
      await checkedAttachmentTarget(ctx, { recordType, recordId }, lookup);
    },

    canChange: async (ctx, recordType, recordId) => {
      const canonicalId = await requireReadableRecord(ctx, recordType, recordId);
      return canChangeRecord(ctx, reader, recordType, canonicalId);
    },

    delete: async (ctx, id) => {
      const attachment = await visibleAttachment(ctx, id, lookup);
      const { recordType, recordId } = attachment;
      const registration = registrationOf(registry, recordType);
      const scoped =
        registration && "permissions" in registration && registration.property
          ? registration
          : undefined;
      if (!scoped && !(await canChangeRecord(ctx, reader, recordType, recordId))) {
        throw refuse(logger, "FORBIDDEN", CHANGE_REFUSAL, {
          attachmentId: attachment.id,
          recordType: attachment.recordType,
          ...(await recordRefusalDetails(registration, recordId, "update")),
        });
      }
      const line = await transact(async (tx) => {
        if (scoped) {
          await requireLockedAttachmentChange(
            securityForWrite(ctx, tx),
            tx,
            scoped,
            attachment,
            logger,
          );
        }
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
      const registration = attachment && enabledRegistration(registry, attachment.recordType);
      if (!attachment || !registration) {
        logger.warn({ reason: "NOT_FOUND", attachmentId: parsed }, "Record attachment refused");
        return null;
      }
      if (!(await canRead(ctx, reader, attachment.recordType, attachment.recordId))) {
        logger.warn(
          {
            reason: "NOT_FOUND",
            attachmentId: attachment.id,
            recordType: attachment.recordType,
            ...(await recordRefusalDetails(registration, attachment.recordId, "read")),
          },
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
        storage: registration.port?.storage,
        bytes: input.bytes,
        uploaded,
        files,
        history,
        clock,
        logger,
      });
    },

    deleteForRecords,

    deleteLeftovers: async () => {
      for (const recordType of Object.keys(registry) as RecordType[]) {
        const registration = enabledRegistration(registry, recordType);
        if (!registration) continue;
        // Attachments first: a record they belong to was committed no later than they were.
        const attached = await recordAttachmentRepository(orm).findRecordIds(recordType);
        for (let start = 0; start < attached.length; start += LEFTOVER_BATCH_SIZE) {
          const batch = attached.slice(start, start + LEFTOVER_BATCH_SIZE);
          const existing = await registration.loadRecords(batch);
          const gone = batch.filter((id) => !existing.has(id));
          if (gone.length > 0) await transact((tx) => deleteForRecords(tx, recordType, gone));
        }
      }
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
