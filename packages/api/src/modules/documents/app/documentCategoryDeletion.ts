import type { ApplicationError, Logger } from "@getbroccoli/sdk";
import { isForeignKeyViolation, type Tx } from "@getbroccoli/sdk/db";

import {
  DOCUMENTS_CATEGORY_FOREIGN_KEY,
  documentCategoryRepository,
  type StoredDocumentCategory,
} from "../db";
import { GENERAL_EMPLOYEE_CATEGORY, isGeneralCategory, keepsCategories } from "../domain";
import { refuseCategory } from "./documentCategoryRefusal";

/** Deletes the locked category once it is empty; the foreign key refuses one a document reached meanwhile. */
export async function deleteDocumentCategory(
  tx: Tx,
  logger: Logger,
  category: StoredDocumentCategory,
): Promise<void> {
  const { key } = category;
  const counts = await documentCategoryRepository(tx).findDocumentCounts();
  if ((counts.get(key) ?? 0) > 0) throw hasDocuments(logger, key);
  await requireOneAccessWithout(tx, logger, category);
  try {
    await documentCategoryRepository(tx).deleteCategory(key);
  } catch (error) {
    if (!isForeignKeyViolation(error, DOCUMENTS_CATEGORY_FOREIGN_KEY)) throw error;
    throw hasDocuments(logger, key);
  }
}

/**
 * Refuses to leave employees' files with the general category alone while it, or a file in it, is
 * not shared as every file is without categories: nobody could change that access any more.
 */
async function requireOneAccessWithout(
  tx: Tx,
  logger: Logger,
  { key, kind }: StoredDocumentCategory,
): Promise<void> {
  if (kind !== "EMPLOYEE_DOCUMENTS") return;
  const repository = documentCategoryRepository(tx);
  const left = (await repository.findCategories()).filter(
    (category) => category.kind === kind && category.key !== key,
  );
  const general = left.find((category) => isGeneralCategory(category.key));
  if (!general || keepsCategories(left)) return;
  const { visibility } = GENERAL_EMPLOYEE_CATEGORY;
  if (
    !general.sensitive &&
    general.visibility === visibility &&
    !(await repository.holdsOtherVisibility(general.key, visibility))
  ) {
    return;
  }
  const ordinary = general.sensitive ? `make “${general.name}” ordinary, and ` : "";
  const message = `Without this category, employees’ files share one access. First ${ordinary}set “${general.name}” and every file in it to “HR, the employee and their manager”.`;
  throw refuseCategory(logger, "CONFLICT", message, "several_accesses", { categoryKey: key });
}

const HAS_DOCUMENTS = "Delete or move this category’s documents first.";

function hasDocuments(logger: Logger, key: string): ApplicationError {
  return refuseCategory(logger, "CONFLICT", HAS_DOCUMENTS, "has_documents", { categoryKey: key });
}
