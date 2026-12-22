import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { RecordAction } from "@getbroccoli/sdk/security";
import type { UploadedFile } from "../../../core/files";

import { checkDocumentType } from "../domain";

/** The answer a document request gives when the document is missing, malformed or hidden. */
export const DOCUMENT_NOT_FOUND = "Document not found.";

/** The answer a folder request gives when the folder is missing, malformed or hidden. */
export const FOLDER_NOT_FOUND = "Folder not found.";

/** Why a document request was refused. */
export type DocumentRefusalCode = "CONFLICT" | "FORBIDDEN" | "INVALID_INPUT" | "NOT_FOUND";

/** The identifiers a refusal names: ids, keys and outcomes only, never a name or a document's content (RULE31). */
export interface DocumentRefusalIds {
  action?: RecordAction;
  documentId?: string;
  folderId?: string;
  /** The employee it is about, or null for a company document. */
  employeeId?: string | null;
  /** A category key, never its name. */
  category?: string;
  valueStatus?: "unregistered";
  field?: string;
}

/**
 * Logs a refusal the caller answers without a thrown error, such as a download that finds nothing;
 * never a name or a document's content (RULE31).
 */
export function logDocumentRefusal(
  logger: Logger,
  code: DocumentRefusalCode,
  ids: DocumentRefusalIds = {},
): void {
  logger.warn(
    { reason: code, recordType: "document", object: "document", property: "category", ...ids },
    "Document refused",
  );
}

/** The refusal a caller sees, logged with the identifiers it named. */
export function refuseDocument(
  logger: Logger,
  code: DocumentRefusalCode,
  message: string,
  ids: DocumentRefusalIds = {},
): ApplicationError {
  logDocumentRefusal(logger, code, ids);
  return new ApplicationError(code, message);
}

/** A checked upload, or its refusal: an invalid file logs its field, never its name (RULE31). */
export function checkedDocument(fileName: unknown, bytes: Buffer, logger: Logger): UploadedFile {
  try {
    return checkDocumentType(fileName, bytes);
  } catch (error) {
    if (error instanceof ApplicationError && error.fieldErrors.length > 0) {
      logDocumentRefusal(logger, "INVALID_INPUT", { field: error.fieldErrors[0]!.field });
    }
    throw error;
  }
}
