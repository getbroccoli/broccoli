import { ApplicationError, type Logger } from "@getbroccoli/sdk";

/** The answer a document request gives when the document is missing, malformed or hidden. */
export const DOCUMENT_NOT_FOUND = "Document not found.";

/** Why a document request was refused. */
export type DocumentRefusalCode = "FORBIDDEN" | "INVALID_INPUT" | "NOT_FOUND";

/** The identifiers a refusal names: ids, keys and outcomes only, never a name or a document's content (RULE31). */
export interface DocumentRefusalIds {
  documentId?: string;
  /** The employee it is about, or null for a company document. */
  employeeId?: string | null;
  /** A category key, never its name. */
  category?: string;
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
  logger.warn({ reason: code, ...ids }, "Document refused");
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
