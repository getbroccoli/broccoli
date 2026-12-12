import {
  ApplicationError,
  invalidInput,
  type ApplicationErrorCode,
  type Logger,
} from "@getbroccoli/sdk";
import { isForeignKeyViolation, type Orm, type Transact, type Tx } from "@getbroccoli/sdk/db";
import type { ProfileDefinitions, SecurityContext } from "@getbroccoli/sdk/security";

import { readProfileDefinitions } from "../../../core/security";
import {
  DOCUMENTS_CATEGORY_FOREIGN_KEY,
  documentRepository,
  type DocumentApprovalProcessKey,
  type DocumentCategoryKind,
  type StoredDocumentCategory,
} from "../db";
import {
  categoryReach,
  DocumentCategoryNameTakenError,
  gainsIfOrdinary,
  parseDocumentCategoryName,
  type DocumentCategoryReach,
} from "../domain";
import { createDocumentCategoryHistory } from "./documentCategoryHistory";

/** A document category with what managing it needs. */
export interface DocumentCategorySetting {
  key: string;
  name: string;
  kind: DocumentCategoryKind;
  /** Reached only by grants naming it, and by the owner. */
  sensitive: boolean;
  approvalProcessKey: DocumentApprovalProcessKey | null;
  /** Documents in it, in every status, whoever may read them. */
  documentCount: number;
  /** The active profiles whose read grants reach it, besides the owner, who reaches every category. */
  reachedBy: DocumentCategoryReach[];
  /** The profiles that would reach it, or more of it, if it turned ordinary; empty while it is ordinary. */
  gainsIfOrdinary: DocumentCategoryReach[];
}

/** A category to add: ordinary, at the end of its kind, under a key of its own. */
export interface CreateDocumentCategoryInput {
  name: string;
  kind: DocumentCategoryKind;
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
  /** Deletes an empty category and returns its key. */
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
      const name = parseDocumentCategoryName(input.name);
      const key = `custom.${newId()}`;
      const position = (await highestPosition(orm, input.kind)) + 1;
      await refuseTakenName(logger, () =>
        transact(async (tx) => {
          await documentRepository(tx).insertCategory({ key, name, kind: input.kind, position });
          const edits = { name: [null, name], kind: [null, input.kind] } as const;
          await categoryHistory.appendEdit(ctx, tx, "CREATED", key, edits);
        }),
      );
      logger.info({ categoryKey: key, kind: input.kind }, "Document category created");
      return settingOfKey(orm, profiles, key);
    },

    async rename(ctx, { key, name: rawName }) {
      requireCategoryManager(ctx);
      const name = parseDocumentCategoryName(rawName);
      await refuseTakenName(logger, () =>
        transact(async (tx) => {
          const [category] = await documentRepository(tx).lockCategories({ key });
          if (!category) throw categoryNotFound(logger, key);
          await documentRepository(tx).updateCategory(key, { name });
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
        const categories = await documentRepository(tx).lockCategories({ kind });
        if (
          !holdsSameKeys(
            categories.map(({ key }) => key),
            keys,
          )
        ) {
          throw refuseCategory(logger, "CONFLICT", ORDER_CHANGED, "order_changed", { kind });
        }
        await documentRepository(tx).reorderCategories(kind, keys);
        await categoryHistory.appendReorder(ctx, tx, categories, keys);
      });
      logger.info({ kind, count: keys.length }, "Document categories reordered");
      return (await readSettings(orm, profiles)).filter(({ kind: each }) => each === kind);
    },

    async setSensitive(ctx, { key, sensitive, confirmedGainingProfileKeys }) {
      requireCategoryManager(ctx);
      let gainingProfileCount = 0;
      await transact(async (tx) => {
        const [category] = await documentRepository(tx).lockCategories({ key });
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
        await documentRepository(tx).updateCategory(key, { sensitive });
        const edits = { sensitive: [String(category.sensitive), String(sensitive)] } as const;
        await categoryHistory.appendEdit(ctx, tx, "UPDATED", key, edits);
      });
      logger.info(
        { categoryKey: key, sensitive, gainingProfileCount },
        "Document category sensitivity changed",
      );
      return settingOfKey(orm, profiles, key);
    },

    async delete(ctx, key) {
      requireCategoryManager(ctx);
      await transact(async (tx) => {
        const [category] = await documentRepository(tx).lockCategories({ key });
        if (!category) throw categoryNotFound(logger, key);
        const counts = await documentRepository(tx).findDocumentCounts();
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
  const repository = documentRepository(db);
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
    sensitive: category.sensitive,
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

/** The highest position the kind's categories hold; 0 when it has none. */
async function highestPosition(orm: Orm, kind: DocumentCategoryKind): Promise<number> {
  const categories = await documentRepository(orm).findCategories();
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
    await documentRepository(tx).deleteCategory(key);
  } catch (error) {
    if (!isForeignKeyViolation(error, DOCUMENTS_CATEGORY_FOREIGN_KEY)) throw error;
    throw hasDocuments(logger, key);
  }
}

/** Only the signed-in holder of the operation manages categories, never through someone else. */
function requireCategoryManager(ctx: SecurityContext): void {
  ctx.requireOwnIdentity();
  ctx.require("documents.MANAGE_CATEGORIES");
}

const CATEGORY_NOT_FOUND = "No document category has this key.";

const ORDER_CHANGED = "The categories changed. Reload and try again.";

const HAS_DOCUMENTS = "Delete or move this category's documents first.";

const GAINING_CHANGED = "Who gains this category changed. Check the list again.";

/** Why a category request was refused, for its log line. */
type DocumentCategoryRefusalReason =
  "name_taken" | "has_documents" | "order_changed" | "gaining_profiles_changed" | "not_found";

/** The identifiers a refusal names: keys and outcomes only, never a name (RULE31). */
interface DocumentCategoryRefusalIds {
  categoryKey?: string;
  kind?: DocumentCategoryKind;
}

/** Logs a refusal the caller answers with an error; never a category name (RULE31). */
function logCategoryRefusal(
  logger: Logger,
  reason: DocumentCategoryRefusalReason,
  ids: DocumentCategoryRefusalIds = {},
): void {
  logger.warn({ ...ids, reason }, "Document category refused");
}

/** The refusal a caller sees, logged with the identifiers it named. */
function refuseCategory(
  logger: Logger,
  code: ApplicationErrorCode,
  message: string,
  reason: DocumentCategoryRefusalReason,
  ids: DocumentCategoryRefusalIds = {},
): ApplicationError {
  logCategoryRefusal(logger, reason, ids);
  return new ApplicationError(code, message);
}

function categoryNotFound(logger: Logger, key: string): ApplicationError {
  return refuseCategory(logger, "NOT_FOUND", CATEGORY_NOT_FOUND, "not_found", { categoryKey: key });
}

function hasDocuments(logger: Logger, key: string): ApplicationError {
  return refuseCategory(logger, "CONFLICT", HAS_DOCUMENTS, "has_documents", { categoryKey: key });
}

/** Runs a write that the name index may refuse, answering a taken name on the `name` field. */
async function refuseTakenName<T>(logger: Logger, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (!(error instanceof DocumentCategoryNameTakenError)) throw error;
    logCategoryRefusal(logger, "name_taken");
    throw invalidInput([{ field: "name", code: "taken" }]);
  }
}
