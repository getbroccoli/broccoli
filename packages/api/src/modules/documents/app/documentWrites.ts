import { invalidInput, parseUuid, type ApplicationError, type Logger } from "@getbroccoli/sdk";
import { isForeignKeyViolation, type Tx } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  DOCUMENTS_CATEGORY_FOREIGN_KEY,
  DOCUMENTS_EMPLOYEE_FOREIGN_KEY,
  DOCUMENTS_FOLDER_FOREIGN_KEY,
  documentRepository,
  type DocumentRow,
  type NewDocument,
} from "../db";
import { unknownCategory } from "./documentCategoryOf";
import { logDocumentRefusal, refuseDocument, type DocumentRefusalIds } from "./documentRefusal";

/** The answer a write gives when its employee is missing or hidden. */
export function employeeNotFound(logger: Logger, employeeId: string | null): ApplicationError {
  return refuseDocument(logger, "NOT_FOUND", "Employee not found.", { employeeId });
}

/** NOT_FOUND unless the employee exists and the caller may read them; a company place passes. */
export async function requireEmployee(
  ctx: SecurityContext,
  employees: Employees,
  employeeId: string | null,
  logger: Logger,
): Promise<void> {
  if (employeeId === null) return;
  const employee = parseUuid(employeeId);
  if (!employee || (await employees.read(ctx, [employee])).size === 0) {
    throw employeeNotFound(logger, employeeId);
  }
}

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
    throw employeeNotFound(logger, newDocument.employeeId);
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

/** The refusal of who sees one company document, which its category decides. */
export function refuseVisibilityOfCompanyDocument(
  logger: Logger,
  ids: DocumentRefusalIds = {},
): ApplicationError {
  logDocumentRefusal(logger, "INVALID_INPUT", { field: "visibility", ...ids });
  return invalidInput([{ field: "visibility", code: "invalid_visibility" }]);
}
