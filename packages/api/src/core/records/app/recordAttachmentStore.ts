import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import {
  authorOf,
  type HistoryAppend,
  type RecordAttachment,
  type RecordStorage,
  type RecordType,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  checkUploadedFileContent,
  MAX_UPLOADED_FILE_BYTES,
  parseUploadedFileName,
  type FileStorageService,
  type UploadedFile,
} from "../../files";
import { lockRecordRow, recordAttachmentRepository } from "../db";
import {
  RECORD_NOT_FOUND,
  refuse,
  requireAttachmentChange,
  type AttachmentLookup,
} from "./recordAttachmentRights";
import type { RecordHistoryService } from "./recordHistoryService";

const ATTACHMENTS_FIELD = "attachments";

/** An upload's sanitised name and the type its extension gives it, or the `file` field's refusal. */
export function checkedUpload(name: string, bytes: Buffer): UploadedFile {
  // A trusted add takes bytes from a module, which the route's body limit never sees.
  if (bytes.length > MAX_UPLOADED_FILE_BYTES) {
    throw new ApplicationError("INVALID_INPUT", "This file is larger than 10 MB.", [
      { field: "file", code: "too_large" },
    ]);
  }
  const uploaded = parseUploadedFileName(name);
  checkUploadedFileContent(uploaded.mimeType, bytes);
  return uploaded;
}

/** The checked upload, or its refusal; an invalid file logs no name (RULE31). */
export function checkedOrRefused(name: string, bytes: Buffer, logger: Logger): UploadedFile {
  try {
    return checkedUpload(name, bytes);
  } catch (error) {
    logger.warn({ reason: "INVALID_INPUT", field: "file" }, "Record attachment refused");
    throw error;
  }
}

/** The identifiers of a stored attachment for the log; never its name or content (RULE31). */
export function attachmentForLog(attachment: RecordAttachment) {
  return {
    attachmentId: attachment.id,
    recordType: attachment.recordType,
    recordId: attachment.recordId,
    sizeBytes: attachment.sizeBytes,
    mimeType: attachment.mimeType,
  };
}

/** What storing a checked attachment needs: the caller, the transaction and the file store. */
export interface StoreAttachment {
  ctx: SecurityContext;
  tx: Tx;
  recordType: RecordType;
  recordId: string;
  storage?: RecordStorage;
  access?: { reader: AttachmentLookup["reader"]; changeRefusal?: "NOT_FOUND" };
  bytes: Buffer;
  uploaded: UploadedFile;
  files: Pick<FileStorageService, "storeFile">;
  history: RecordHistoryService;
  clock: () => Date;
  logger: Logger;
}

/** Stores the bytes, the row and the history line together, so a failure leaves none of them. */
export async function storeAttachment({
  ctx,
  tx,
  recordType,
  recordId,
  storage,
  access,
  bytes,
  uploaded,
  files,
  history,
  clock,
  logger,
}: StoreAttachment): Promise<RecordAttachment> {
  // Uploads can share the lock, while an edit or delete waits until storing the file finishes.
  if (storage && !(await lockRecordRow(tx, storage, recordId, {}, "share"))) {
    throw refuse(logger, "NOT_FOUND", RECORD_NOT_FOUND, { recordType, recordId });
  }
  if (storage && access) {
    await requireAttachmentChange(
      ctx,
      recordType,
      recordId,
      { reader: access.reader, logger },
      access.changeRefusal,
    );
  }
  const fileId = await files.storeFile(tx, { content: bytes, mimeType: uploaded.mimeType });
  const attachment = await recordAttachmentRepository(tx).insert({
    recordType,
    recordId,
    fileId,
    name: uploaded.name,
    sizeBytes: bytes.length,
    mimeType: uploaded.mimeType,
    addedBy: authorOf(ctx),
    addedAt: clock(),
  });
  await history.append(ctx, tx, {
    recordType,
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY" },
    records: [{ recordId, changes: [change(null, uploaded.name)] }],
  });
  return attachment;
}

/** The history line of an attachment deleted; its old value keeps the name after the bytes go. */
export function deletion(attachment: RecordAttachment): HistoryAppend {
  return {
    recordType: attachment.recordType,
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY" },
    records: [{ recordId: attachment.recordId, changes: [change(attachment.name, null)] }],
  };
}

function change(oldValue: string | null, newValue: string | null) {
  return { field: ATTACHMENTS_FIELD, oldValue, newValue };
}
