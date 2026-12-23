import type { Logger } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { documentCategoryRepository, type NewDocumentCategory } from "../db";
import { parseFolderName } from "../domain";
import { createDocumentCategoryHistory } from "./documentCategoryHistory";
import { requireFittingVisibility } from "./documentCategoryRefusal";
import type { CreateDocumentCategoryInput } from "./documentCategoryService";

const history = createDocumentCategoryHistory();

/** A company's own category, its name and visibility checked, under a key no other one gets. */
export function newDocumentCategory(
  { name, kind, sensitive, visibility }: CreateDocumentCategoryInput,
  id: string,
  logger: Logger,
): Omit<NewDocumentCategory, "position"> {
  if (visibility) requireFittingVisibility(logger, visibility, kind);
  return {
    key: `custom.${id}`,
    name: parseFolderName(name),
    kind,
    sensitive: sensitive ?? false,
    visibility: visibility ?? null,
  };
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
