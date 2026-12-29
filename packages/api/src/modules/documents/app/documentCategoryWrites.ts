import type { Logger } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { ProfileDefinitions, SecurityContext } from "@getbroccoli/sdk/security";

import { documentCategoryRepository, type NewDocumentCategory } from "../db";
import { losesIfSensitive, parseFolderName, type DocumentCategoryValue } from "../domain";
import { createDocumentCategoryHistory } from "./documentCategoryHistory";
import { requireConfirmedLosses, requireFittingVisibility } from "./documentCategoryRefusal";
import type { CreateDocumentCategoryInput } from "./documentCategoryService";

const history = createDocumentCategoryHistory();

/**
 * A new category under its server-assigned key, its name and visibility checked, and who
 * will not see a sensitive one confirmed.
 */
export function newDocumentCategory(
  { name, kind, sensitive, visibility, confirmedLosingProfileKeys }: CreateDocumentCategoryInput,
  category: DocumentCategoryValue,
  definitions: ProfileDefinitions,
  logger: Logger,
): Omit<NewDocumentCategory, "position"> {
  if (visibility) requireFittingVisibility(logger, visibility, kind);
  const storedName = parseFolderName(name);
  if (sensitive) {
    const losing = losesIfSensitive(definitions, category);
    requireConfirmedLosses(logger, losing, confirmedLosingProfileKeys, { name: storedName });
  }
  return {
    key: category.key,
    name: storedName,
    kind,
    sensitive: sensitive ?? false,
    visibility: visibility ?? null,
  };
}

/** A company's own category before any choice to make it sensitive. */
export function customCategory(id: string): DocumentCategoryValue {
  return { key: `custom.${id}`, sensitive: false };
}

/** Inserts the category with its history line. */
export async function insertDocumentCategory(
  ctx: SecurityContext,
  tx: Tx,
  category: NewDocumentCategory,
): Promise<void> {
  const { key, name, kind, sensitive, visibility } = category;
  await documentCategoryRepository(tx).insertCategory(category);
  await history.appendEdit(ctx, tx, "CREATED", key, {
    name: [null, name],
    kind: [null, kind],
    ...(sensitive && { sensitive: [null, "true"] }),
    ...(visibility && { visibility: [null, visibility] }),
  });
}
