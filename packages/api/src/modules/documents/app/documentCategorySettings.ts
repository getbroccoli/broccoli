import { ApplicationError } from "@getbroccoli/sdk";
import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { ProfileDefinitions } from "@getbroccoli/sdk/security";

import { readProfileDefinitions } from "../../../core/security";
import {
  documentCategoryRepository,
  type DocumentCategoryKind,
  type StoredDocumentCategory,
} from "../db";
import { categoryReach, gainsIfOrdinary, isGeneralCategory, losesIfSensitive } from "../domain";
import { CATEGORY_NOT_FOUND } from "./documentCategoryRefusal";
import type { DocumentCategorySetting } from "./documentCategoryService";

/** Every category with its documents and who reaches it, reading the workspace's profiles once. */
export async function readSettings(
  db: Orm | Tx,
  profiles: ProfileDefinitions,
): Promise<DocumentCategorySetting[]> {
  const repository = documentCategoryRepository(db);
  const [categories, counts, definitions] = await Promise.all([
    repository.findCategories(),
    repository.findDocumentCounts(),
    readProfileDefinitions(db, profiles),
  ]);
  return inDisplayOrder(categories).map((category) => settingOf(category, counts, definitions));
}

/** The category's setting, read after a change to it. */
export async function settingOfKey(
  orm: Orm,
  profiles: ProfileDefinitions,
  key: string,
): Promise<DocumentCategorySetting> {
  const settings = await readSettings(orm, profiles);
  const setting = settings.find((candidate) => candidate.key === key);
  if (!setting) throw new ApplicationError("NOT_FOUND", CATEGORY_NOT_FOUND);
  return setting;
}

function settingOf(
  category: StoredDocumentCategory,
  counts: ReadonlyMap<string, number>,
  definitions: ProfileDefinitions,
): DocumentCategorySetting {
  return {
    key: category.key,
    name: category.name,
    kind: category.kind,
    general: isGeneralCategory(category.key),
    sensitive: category.sensitive,
    visibility: category.visibility,
    approvalProcessKey: category.approvalProcessKey,
    documentCount: counts.get(category.key) ?? 0,
    reachedBy: categoryReach(definitions, category),
    gainsIfOrdinary: gainsIfOrdinary(definitions, category),
    losesIfSensitive: losesIfSensitive(definitions, category),
  };
}

/** The kinds in the order Settings lists them, each by position. */
const KIND_ORDER: readonly DocumentCategoryKind[] = ["EMPLOYEE_DOCUMENTS", "COMPANY_DOCUMENTS"];

function inDisplayOrder(categories: readonly StoredDocumentCategory[]): StoredDocumentCategory[] {
  return [...categories].sort(
    (left, right) =>
      KIND_ORDER.indexOf(left.kind) - KIND_ORDER.indexOf(right.kind) ||
      left.position - right.position ||
      left.key.localeCompare(right.key),
  );
}
