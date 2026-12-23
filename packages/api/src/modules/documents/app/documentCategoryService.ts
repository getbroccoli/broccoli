import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import { isForeignKeyViolation, type Orm, type Transact, type Tx } from "@getbroccoli/sdk/db";
import type { ProfileDefinitions, SecurityContext } from "@getbroccoli/sdk/security";

import { readProfileDefinitions } from "../../../core/security";
import {
  DOCUMENTS_CATEGORY_FOREIGN_KEY,
  documentCategoryRepository,
  type DocumentApprovalProcessKey,
  type DocumentCategoryKind,
  type StoredDocumentCategory,
} from "../db";
import {
  categoryReach,
  gainsIfOrdinary,
  isGeneralCategory,
  keepsCategories,
  parseFolderName,
  type DocumentCategoryReach,
  type DocumentVisibility,
} from "../domain";
import { createDocumentCategoryHistory } from "./documentCategoryHistory";
import { insertDocumentCategory, newDocumentCategory } from "./documentCategoryWrites";
import {
  CATEGORY_NOT_FOUND,
  categoryNotFound,
  refuseCategory,
  refuseTakenName,
  requireFittingVisibility,
  requireCategoryManager,
} from "./documentCategoryRefusal";

/** A document category with what managing it needs. */
export interface DocumentCategorySetting {
  key: string;
  name: string;
  kind: DocumentCategoryKind;
  /** The one category of its kind in a company that keeps folders and labels only. */
  general: boolean;
  /** Reached only by grants naming it, and by the owner. */
  sensitive: boolean;
  /** Who sees its files; null leaves that to the permission profiles. */
  visibility: DocumentVisibility | null;
  approvalProcessKey: DocumentApprovalProcessKey | null;
  /** Documents in it, in every status, whoever may read them. */
  documentCount: number;
  /** The active profiles whose read grants reach it, besides the owner, who reaches every category. */
  reachedBy: DocumentCategoryReach[];
  /** The profiles that would reach it, or more of it, if it turned ordinary; empty while it is ordinary. */
  gainsIfOrdinary: DocumentCategoryReach[];
}

/** A category to add at the end of its kind, under a key of its own. */
export interface CreateDocumentCategoryInput {
  name: string;
  kind: DocumentCategoryKind;
  /** Ordinary when absent. */
  sensitive?: boolean | null;
  /** Left to the permission profiles when absent. */
  visibility?: DocumentVisibility | null;
}

export interface SetDocumentCategoryVisibilityInput {
  key: string;
  visibility: DocumentVisibility;
}

export interface RenameDocumentCategoryInput {
  key: string;
  name: string;
}

/** Every category of the kind, in the new order. */
export interface ReorderDocumentCategoriesInput {
  kind: DocumentCategoryKind;
  keys: string[];
}

export interface SetDocumentCategorySensitiveInput {
  key: string;
  sensitive: boolean;
  /** When turning it ordinary: the profile keys the caller saw in `gainsIfOrdinary`. */
  confirmedGainingProfileKeys?: string[] | null;
}

/** What Settings → Documents manages: the categories and who reaches them. */
export interface DocumentCategoryService {
  /** Every category, employee documents first, then the company's, each by position. */
  listSettings(ctx: SecurityContext): Promise<DocumentCategorySetting[]>;
  create(
    ctx: SecurityContext,
    input: CreateDocumentCategoryInput,
  ): Promise<DocumentCategorySetting>;
  rename(
    ctx: SecurityContext,
    input: RenameDocumentCategoryInput,
  ): Promise<DocumentCategorySetting>;
  /** Puts every category of the kind in the order given and returns them in it. */
  reorder(
    ctx: SecurityContext,
    input: ReorderDocumentCategoriesInput,
  ): Promise<DocumentCategorySetting[]>;
  /** Turns a category sensitive, or ordinary once the caller confirmed who gains it. */
  setSensitive(
    ctx: SecurityContext,
    input: SetDocumentCategorySensitiveInput,
  ): Promise<DocumentCategorySetting>;
  /**
   * Changes who sees a company category's files, or what an employee category's new files start with.
   * Refused for employees' files while the company has no categories for them: they share one access.
   */
  setVisibility(
    ctx: SecurityContext,
    input: SetDocumentCategoryVisibilityInput,
  ): Promise<DocumentCategorySetting>;
  /**
   * Deletes an empty category and returns its key. Refused for the general category while the company
   * has no other of its kind: files without a category are kept there.
   */
  delete(ctx: SecurityContext, key: string): Promise<string>;
}

export interface DocumentCategoryServiceDependencies {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  /** The built-in profiles; a request reads the workspace's own on top of them. */
  profiles: ProfileDefinitions;
  /** A fresh id, which a new category's key carries for good. */
  newId: () => string;
}

export function createDocumentCategoryService({
  orm,
  transact,
  logger,
  profiles,
  newId,
}: DocumentCategoryServiceDependencies): DocumentCategoryService {
  return {
    async listSettings(ctx) {
      requireCategoryManager(ctx);
      return readSettings(orm, profiles);
    },

    async create(ctx, input) {
      requireCategoryManager(ctx);
      const category = newDocumentCategory(input, newId(), logger);
      const position = (await highestPosition(orm, input.kind)) + 1;
      await refuseTakenName(logger, () =>
        transact((tx) => insertDocumentCategory(ctx, tx, { ...category, position })),
      );
      logger.info({ categoryKey: category.key, kind: input.kind }, "Document category created");
      return settingOfKey(orm, profiles, category.key);
    },

    async rename(ctx, { key, name: rawName }) {
      requireCategoryManager(ctx);
      const name = parseFolderName(rawName);
      await refuseTakenName(logger, () =>
        transact(async (tx) => {
          const [category] = await documentCategoryRepository(tx).lockCategories({ key });
          if (!category) throw categoryNotFound(logger, key);
          await documentCategoryRepository(tx).updateCategory(key, { name });
          await categoryHistory.appendEdit(ctx, tx, "UPDATED", key, {
            name: [category.name, name],
          });
        }),
      );
      logger.info({ categoryKey: key }, "Document category renamed");
      return settingOfKey(orm, profiles, key);
    },

    async reorder(ctx, { kind, keys }) {
      requireCategoryManager(ctx);
      await transact(async (tx) => {
        const categories = await documentCategoryRepository(tx).lockCategories({ kind });
        if (
          !holdsSameKeys(
            categories.map(({ key }) => key),
            keys,
          )
        ) {
          throw refuseCategory(logger, "CONFLICT", ORDER_CHANGED, "order_changed", { kind });
        }
        await documentCategoryRepository(tx).reorderCategories(kind, keys);
        await categoryHistory.appendReorder(ctx, tx, categories, keys);
      });
      logger.info({ kind, count: keys.length }, "Document categories reordered");
      return (await readSettings(orm, profiles)).filter(({ kind: each }) => each === kind);
    },

    async setSensitive(ctx, { key, sensitive, confirmedGainingProfileKeys }) {
      requireCategoryManager(ctx);
      let gainingProfileCount = 0;
      await transact(async (tx) => {
        const [category] = await documentCategoryRepository(tx).lockCategories({ key });
        if (!category) throw categoryNotFound(logger, key);
        const gaining = sensitive
          ? []
          : gainsIfOrdinary(await readProfileDefinitions(tx, profiles), category);
        gainingProfileCount = gaining.length;
        if (
          !sensitive &&
          !holdsSameKeys(
            gaining.map(({ profileKey }) => profileKey),
            confirmedGainingProfileKeys ?? [],
          )
        ) {
          throw refuseCategory(logger, "CONFLICT", GAINING_CHANGED, "gaining_profiles_changed", {
            categoryKey: key,
          });
        }
        await documentCategoryRepository(tx).updateCategory(key, { sensitive });
        const edits = { sensitive: [String(category.sensitive), String(sensitive)] } as const;
        await categoryHistory.appendEdit(ctx, tx, "UPDATED", key, edits);
      });
      logger.info(
        { categoryKey: key, sensitive, gainingProfileCount },
        "Document category sensitivity changed",
      );
      return settingOfKey(orm, profiles, key);
    },

    async setVisibility(ctx, { key, visibility }) {
      requireCategoryManager(ctx);
      await transact(async (tx) => {
        const [category] = await documentCategoryRepository(tx).lockCategories({ key });
        if (!category) throw categoryNotFound(logger, key);
        requireFittingVisibility(logger, visibility, category.kind);
        if (category.kind === "EMPLOYEE_DOCUMENTS" && !(await sortsIntoCategories(tx, category))) {
          throw refuseCategory(logger, "CONFLICT", ONE_ACCESS, "one_access", { categoryKey: key });
        }
        await documentCategoryRepository(tx).updateCategory(key, { visibility });
        const edits = { visibility: [category.visibility, visibility] } as const;
        await categoryHistory.appendEdit(ctx, tx, "UPDATED", key, edits);
      });
      logger.info({ categoryKey: key, visibility }, "Document category visibility changed");
      return settingOfKey(orm, profiles, key);
    },

    async delete(ctx, key) {
      requireCategoryManager(ctx);
      await transact(async (tx) => {
        const [category] = await documentCategoryRepository(tx).lockCategories({ key });
        if (!category) throw categoryNotFound(logger, key);
        if (isGeneralCategory(key) && !(await sortsIntoCategories(tx, category))) {
          throw refuseCategory(logger, "CONFLICT", ONLY_PLACE, "only_place", { categoryKey: key });
        }
        const counts = await documentCategoryRepository(tx).findDocumentCounts();
        if ((counts.get(key) ?? 0) > 0) throw hasDocuments(logger, key);
        await deleteWithoutDocuments(tx, logger, key);
        await categoryHistory.appendEdit(ctx, tx, "DELETED", key, { name: [category.name, null] });
      });
      logger.info({ categoryKey: key }, "Document category deleted");
      return key;
    },
  };
}

const categoryHistory = createDocumentCategoryHistory();

/** Every category with its documents and who reaches it, reading the workspace's profiles once. */
async function readSettings(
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

async function settingOfKey(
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

/** Whether the company has categories of the same kind to sort files into, not only the general one. */
async function sortsIntoCategories(tx: Tx, { kind }: StoredDocumentCategory): Promise<boolean> {
  const categories = await documentCategoryRepository(tx).findCategories();
  return keepsCategories(categories.filter((category) => category.kind === kind));
}

/** The highest position the kind's categories hold; 0 when it has none. */
async function highestPosition(orm: Orm, kind: DocumentCategoryKind): Promise<number> {
  const categories = await documentCategoryRepository(orm).findCategories();
  return categories
    .filter((category) => category.kind === kind)
    .reduce((highest, { position }) => Math.max(highest, position), 0);
}

/** Whether both hold exactly the same keys, each once. */
function holdsSameKeys(current: readonly string[], wanted: readonly string[]): boolean {
  const have = new Set(current);
  const asked = new Set(wanted);
  return have.size === asked.size && [...have].every((key) => asked.has(key));
}

/** Deletes the locked, empty category; the foreign key refuses one a document reached meanwhile. */
async function deleteWithoutDocuments(tx: Tx, logger: Logger, key: string): Promise<void> {
  try {
    await documentCategoryRepository(tx).deleteCategory(key);
  } catch (error) {
    if (!isForeignKeyViolation(error, DOCUMENTS_CATEGORY_FOREIGN_KEY)) throw error;
    throw hasDocuments(logger, key);
  }
}

const ONE_ACCESS = "Add a category first. Without categories, employees' files share one access.";

const ONLY_PLACE = "Add a category first. Files without a category are kept here.";

const ORDER_CHANGED = "The categories changed. Reload and try again.";

const HAS_DOCUMENTS = "Delete or move this category's documents first.";

const GAINING_CHANGED = "Who gains this category changed. Check the list again.";

function hasDocuments(logger: Logger, key: string): ApplicationError {
  return refuseCategory(logger, "CONFLICT", HAS_DOCUMENTS, "has_documents", { categoryKey: key });
}
