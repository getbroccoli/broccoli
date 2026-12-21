import { invalidInput, type Logger } from "@getbroccoli/sdk";
import { isForeignKeyViolation, type Tx } from "@getbroccoli/sdk/db";

import {
  DOCUMENTS_CATEGORY_FOREIGN_KEY,
  DOCUMENTS_EMPLOYEE_FOREIGN_KEY,
  DOCUMENTS_FOLDER_FOREIGN_KEY,
  documentRepository,
  type DocumentRow,
  type NewDocument,
} from "../db";
import { unknownCategory } from "./documentCategoryOf";
import { logDocumentRefusal, refuseDocument } from "./documentRefusal";

/** The answer an add gives when its employee is missing or hidden. */
export const EMPLOYEE_NOT_FOUND = "Employee not found.";

/**
 * Inserts the checked document; an employee deleted between the checks and the insert answers the
 * not found refusal, which rolls the stored file back with the transaction.
 */
export async function insertDocument(
  tx: Tx,
  newDocument: NewDocument,
  logger: Logger,
): Promise<DocumentRow> {
  try {
    return await withoutVanishedPlace(logger, () => documentRepository(tx).insert(newDocument));
  } catch (error) {
    if (!isForeignKeyViolation(error, DOCUMENTS_EMPLOYEE_FOREIGN_KEY)) throw error;
    throw refuseDocument(logger, "NOT_FOUND", EMPLOYEE_NOT_FOUND, {
      employeeId: newDocument.employeeId,
    });
  }
}

/**
 * Runs the write; a category or folder deleted between the checks and the write answers the
 * refusal the check would.
 */
export async function withoutVanishedPlace<T>(logger: Logger, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isForeignKeyViolation(error, DOCUMENTS_CATEGORY_FOREIGN_KEY)) throw unknownCategory(logger);
    if (!isForeignKeyViolation(error, DOCUMENTS_FOLDER_FOREIGN_KEY)) throw error;
    logDocumentRefusal(logger, "INVALID_INPUT", { field: "folderId" });
    throw invalidInput([{ field: "folderId", code: "invalid_folder" }]);
  }
}
