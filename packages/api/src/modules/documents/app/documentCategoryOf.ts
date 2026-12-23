import { ApplicationError, invalidInput, type Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";

import { documentCategoryRepository } from "../db";
import { logDocumentRefusal } from "./documentRefusal";

/** The category with this key and the kind its subject needs, or INVALID_INPUT on the `category` field. */
export async function categoryFor(
  orm: Orm,
  key: string,
  employeeId: string | null,
  logger: Logger,
) {
  const category = await documentCategoryRepository(orm).findCategory(key);
  const kind = employeeId === null ? "COMPANY_DOCUMENTS" : "EMPLOYEE_DOCUMENTS";
  if (!category || category.kind !== kind) {
    // Only a stored key is logged; any other text is the caller's, not a category (RULE31).
    throw unknownCategory(logger, { ...(category && { category: category.key }), employeeId });
  }
  return category;
}

/** The refusal of a category that no longer exists, logged with its field (RULE31). */
export function unknownCategory(
  logger: Logger,
  ids: { category?: string; employeeId?: string | null } = {},
): ApplicationError {
  logDocumentRefusal(logger, "INVALID_INPUT", { field: "category", ...ids });
  return invalidInput([{ field: "category", code: "unknown_category" }]);
}
