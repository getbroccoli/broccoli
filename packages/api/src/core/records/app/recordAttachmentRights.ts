import { ApplicationError, parseUuid } from "@getbroccoli/sdk";
import type { ApplicationErrorCode, Logger } from "@getbroccoli/sdk";
import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type {
  RecordType,
  RecordStorage,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  type AttachmentAge,
  recordAttachmentRepository,
  recordVersion,
  type StoredRecordAttachment,
} from "../db";
import { recordFacts, recordRefusalDetails, recordValueDetails, registrationOf } from "../domain";
import type { RecordHistoryReaderService } from "./recordHistoryReaderService";

export const READ_REFUSAL = "You cannot read these attachments.";
export const CHANGE_REFUSAL = "You cannot change attachments on this record.";
export const RECORD_NOT_FOUND = "Record not found.";
export const ATTACHMENT_NOT_FOUND = "Attachment not found.";

/** What a rights check and a lookup need: the store, the registry, the reader and the log. */
export interface AttachmentLookup {
  orm: Orm;
  registry: RecordTypeRegistry;
  reader: Pick<RecordHistoryReaderService, "filterReadable" | "readAccess">;
  logger: Logger;
}

export interface AttachmentTarget {
  recordType: RecordType;
  recordId: string;
  storage?: RecordStorage;
  version?: string;
}

/** Checks a deletion against the locked record, including its current subject and property. */
export async function requireLockedAttachmentChange(
  ctx: SecurityContext,
  tx: Tx,
  registration: Extract<RecordTypeRegistration, { permissions: unknown }>,
  { id: attachmentId, recordType, recordId }: StoredRecordAttachment,
  logger: Logger,
): Promise<void> {
  const { object, editableFields } = registration.permissions;
  const facts = await recordFacts(registration, recordId, tx);
  const details = {
    attachmentId,
    recordType,
    recordId,
    object,
    property: registration.property?.name,
    ...recordValueDetails(facts?.record),
  };
  if (!facts)
    throw refuse(logger, "NOT_FOUND", ATTACHMENT_NOT_FOUND, { ...details, action: "read" });
  try {
    await ctx.requireInScope(object, "read", facts.subject, facts.record);
  } catch (error) {
    if (error instanceof ApplicationError && error.code === "FORBIDDEN") {
      throw refuse(logger, "NOT_FOUND", ATTACHMENT_NOT_FOUND, { ...details, action: "read" });
    }
    throw error;
  }
  const access = await ctx.recordAccess(object, [facts.subject], facts.record);
  if (!editableFields.length || access.get(facts.subject)?.canUpdate !== true) {
    throw refuse(logger, "FORBIDDEN", CHANGE_REFUSAL, { ...details, action: "update" });
  }
  const reason = registration.keepAttachments?.(facts.loaded) ?? null;
  if (reason !== null) throw refuse(logger, "CONFLICT", reason, details);
}

/** Checks a deletion for a type with no property, whose rights are not read under a lock. */
export async function requireUnlockedAttachmentChange(
  ctx: SecurityContext,
  { registry, reader, logger }: AttachmentLookup,
  { id: attachmentId, recordType, recordId }: StoredRecordAttachment,
): Promise<void> {
  const registration = registrationOf(registry, recordType);
  if (!(await canChange(ctx, reader, recordType, recordId))) {
    throw refuse(logger, "FORBIDDEN", CHANGE_REFUSAL, {
      attachmentId,
      recordType,
      ...(await recordRefusalDetails(registration, recordId, "update")),
    });
  }
  const reason = await keptReasonOf(registration, recordId);
  if (reason !== null) {
    throw refuse(logger, "CONFLICT", reason, { attachmentId, recordType, recordId });
  }
}

/** Why the record's files may not be deleted now; null when they may be. */
export async function keptReasonOf(
  registration: RecordTypeRegistration | undefined,
  recordId: string,
): Promise<string | null> {
  if (!registration?.keepAttachments) return null;
  const record = (await registration.loadRecords([recordId])).get(recordId);
  return record === undefined ? null : registration.keepAttachments(record);
}

/**
 * Checks the canonical record. Store calls also take its version before invoking the module's
 * permission callbacks, which are free to read on the pool.
 */
export async function checkedAttachmentTarget(
  ctx: SecurityContext,
  { recordType, recordId: askedId }: Pick<AttachmentTarget, "recordType" | "recordId">,
  { orm, registry, reader, logger }: AttachmentLookup,
  options?: { forStore?: true; changeRefusal?: "NOT_FOUND" },
): Promise<AttachmentTarget> {
  const registration = writableType(registry, recordType, logger);
  const recordId = await existingRecord(registration, recordType, askedId, logger);
  const storage = registration.port?.storage;
  const version =
    options?.forStore && storage ? await recordVersion(orm, storage, recordId) : undefined;
  if (options?.forStore && storage && version === undefined) {
    throw refuse(logger, "NOT_FOUND", RECORD_NOT_FOUND, { recordType, recordId });
  }
  await requireAttachmentChange(
    ctx,
    recordType,
    recordId,
    { reader, logger, registration },
    options?.changeRefusal,
  );
  return { recordType, recordId, storage, version };
}

/** The type when it turns attachments on; undefined when it is unregistered or has them off. */
export function enabledRegistration(
  registry: RecordTypeRegistry,
  recordType: RecordType,
): RecordTypeRegistration | undefined {
  const registration = registrationOf(registry, recordType);
  return registration?.attachments === true ? registration : undefined;
}

/** The type when it turns attachments on, or FORBIDDEN: no reader learns whether the type exists. */
export function readableType(
  registry: RecordTypeRegistry,
  recordType: RecordType,
  logger: Logger,
): RecordTypeRegistration {
  const registration = enabledRegistration(registry, recordType);
  if (!registration) throw refuse(logger, "FORBIDDEN", READ_REFUSAL, { recordType });
  return registration;
}

/** The type when it turns attachments on, or NOT_FOUND: an add treats a type with them off as missing. */
export function writableType(
  registry: RecordTypeRegistry,
  recordType: RecordType,
  logger: Logger,
): RecordTypeRegistration {
  const registration = enabledRegistration(registry, recordType);
  if (!registration) throw refuse(logger, "NOT_FOUND", RECORD_NOT_FOUND, { recordType });
  return registration;
}

/** The canonical id of a record that still exists, or NOT_FOUND: a person cannot attach to nothing. */
async function existingRecord(
  registration: RecordTypeRegistration,
  recordType: RecordType,
  askedId: string,
  logger: Logger,
): Promise<string> {
  const canonicalId = registration.canonicalId(askedId);
  if (!canonicalId) throw refuse(logger, "NOT_FOUND", RECORD_NOT_FOUND, { recordType });
  const records = await registration.loadRecords([canonicalId]);
  if (!records.has(canonicalId)) {
    throw refuse(logger, "NOT_FOUND", RECORD_NOT_FOUND, { recordType });
  }
  return canonicalId;
}

/** Whether the caller may read the record by its type's rule, as history reads it. */
export async function canRead(
  ctx: SecurityContext,
  reader: AttachmentLookup["reader"],
  recordType: RecordType,
  recordId: string,
): Promise<boolean> {
  const readable = await reader.filterReadable(ctx, recordType, [recordId]);
  return readable.includes(recordId);
}

/** Whether the caller may change the record, which is what adding or deleting an attachment needs. */
export async function canChange(
  ctx: SecurityContext,
  reader: AttachmentLookup["reader"],
  recordType: RecordType,
  recordId: string,
): Promise<boolean> {
  const access = await reader.readAccess(ctx, recordType, [recordId]);
  return access.get(recordId)?.canUpdate === true;
}

/** Check upload rights in the same order as the initial lookup, preserving each route's refusal. */
async function requireAttachmentChange(
  ctx: SecurityContext,
  recordType: RecordType,
  recordId: string,
  {
    reader,
    logger,
    registration,
  }: Pick<AttachmentLookup, "reader" | "logger"> & {
    registration: RecordTypeRegistration;
  },
  changeRefusal: "FORBIDDEN" | "NOT_FOUND" = "FORBIDDEN",
): Promise<void> {
  if (!(await canRead(ctx, reader, recordType, recordId))) {
    throw refuse(logger, "NOT_FOUND", RECORD_NOT_FOUND, {
      recordType,
      ...(await recordRefusalDetails(registration, recordId, "read")),
    });
  }
  if (!(await canChange(ctx, reader, recordType, recordId))) {
    const details = await recordRefusalDetails(registration, recordId, "update");
    const message = changeRefusal === "NOT_FOUND" ? RECORD_NOT_FOUND : CHANGE_REFUSAL;
    throw refuse(logger, changeRefusal, message, { recordType, ...details });
  }
}

/** Which of these records' attachments the caller may see, given they may read the records. */
export async function attachmentsVisibleTo(
  ctx: SecurityContext,
  registration: RecordTypeRegistration | undefined,
  recordIds: readonly string[],
): Promise<(attachment: AttachmentAge) => boolean> {
  const since = await registration?.attachmentsReadableSince?.(ctx, recordIds);
  return ({ recordId, addedAt }) => {
    const from = since?.get(recordId);
    return from === undefined || addedAt >= from;
  };
}

/** An attachment the caller may see on a record they may read; NOT_FOUND otherwise, naming nothing. */
export async function visibleAttachment(
  ctx: SecurityContext,
  id: string,
  { orm, registry, reader, logger }: AttachmentLookup,
): Promise<StoredRecordAttachment> {
  const parsed = parseUuid(id);
  const attachment = parsed ? await recordAttachmentRepository(orm).findById(parsed) : null;
  const registration = attachment && enabledRegistration(registry, attachment.recordType);
  if (!attachment || !registration) {
    throw refuse(logger, "NOT_FOUND", ATTACHMENT_NOT_FOUND, { attachmentId: parsed ?? undefined });
  }
  if (!(await canRead(ctx, reader, attachment.recordType, attachment.recordId))) {
    throw refuse(logger, "NOT_FOUND", ATTACHMENT_NOT_FOUND, {
      attachmentId: attachment.id,
      recordType: attachment.recordType,
      ...(await recordRefusalDetails(registration, attachment.recordId, "read")),
    });
  }
  const isVisible = await attachmentsVisibleTo(ctx, registration, [attachment.recordId]);
  if (!isVisible(attachment)) {
    const { id: attachmentId, recordType, recordId } = attachment;
    throw refuse(logger, "NOT_FOUND", ATTACHMENT_NOT_FOUND, { attachmentId, recordType, recordId });
  }
  return attachment;
}

/** The refusal a caller sees, logged with the identifiers it named, never a file name or content. */
export function refuse(
  logger: Logger,
  code: ApplicationErrorCode,
  message: string,
  ids: {
    recordType?: RecordType;
    recordId?: string;
    attachmentId?: string;
  } & Partial<Awaited<ReturnType<typeof recordRefusalDetails>>>,
): ApplicationError {
  logger.warn({ reason: code, ...ids }, "Record attachment refused");
  return new ApplicationError(code, message);
}
