import { ApplicationError, parseUuid, type Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import {
  isInRecordScope,
  type RecordAction,
  type RecordScope,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

import {
  documentRepository,
  type DocumentRepository,
  type DocumentRow,
  type StoredDocumentCategory,
} from "../db";
import { DOCUMENT_NOT_FOUND, logDocumentRefusal, refuseDocument } from "./documentRefusal";

const CHANGE_REFUSAL = "You cannot change this employee's documents.";

/** A document row about an employee; every row this module serves is about one. */
export type EmployeeDocumentRow = DocumentRow & { employeeId: string };

/** The document checks of who reads and changes what, by the category and the employee it is about. */
export interface DocumentAccess {
  /** The subjects each category's grants reach for the action, by category key, both kinds. */
  categoryScopes(ctx: SecurityContext, action: RecordAction): Promise<Map<string, RecordScope>>;
  /** The document when the caller may read it; null for a missing, malformed, hidden or unreadable one. */
  findReadable(ctx: SecurityContext, id: string): Promise<EmployeeDocumentRow | null>;
  /** The document, or the NOT_FOUND refusal that hides one the caller may not read. */
  readable(ctx: SecurityContext, id: string): Promise<EmployeeDocumentRow>;
  /** Refuses an add in this category the caller's create grants do not reach, nor any create. */
  requireCreate(ctx: SecurityContext, employeeId: string, category: string): Promise<void>;
  /** Refuses a change the caller's grants do not reach; a move also needs update in its new category. */
  requireChange(
    ctx: SecurityContext,
    action: "update" | "delete",
    row: EmployeeDocumentRow,
    toCategory?: string,
  ): Promise<void>;
  /**
   * The ids among these the caller may read; a gone document's id only when the caller's read
   * reaches every employee category, as its history values then stay shown.
   */
  readableIds(ctx: SecurityContext, ids: readonly string[]): Promise<Set<string>>;
  /** The ids among these whose documents the caller may change now. */
  editableIds(ctx: SecurityContext, ids: readonly string[]): Promise<Set<string>>;
  /** The ids among these whose documents the caller may delete now. */
  deletableIds(ctx: SecurityContext, ids: readonly string[]): Promise<Set<string>>;
}

export function createDocumentAccess({
  orm,
  logger,
}: {
  orm: Orm;
  logger: Logger;
}): DocumentAccess {
  const documents = documentRepository(orm);
  return {
    categoryScopes: (ctx, action) => categoryScopesOf(ctx, documents, action),
    findReadable: (ctx, id) => findReadable(ctx, id, documents, logger),
    readable: (ctx, id) => readable(ctx, id, documents, logger),
    requireCreate: (ctx, employeeId, category) =>
      requireCreate(ctx, employeeId, category, documents, logger),
    requireChange: (ctx, action, row, toCategory) =>
      requireChange(ctx, action, row, toCategory, documents, logger),
    readableIds: (ctx, ids) => readableIds(ctx, ids, documents),
    editableIds: (ctx, ids) => changeableIds(ctx, ids, "update", documents),
    deletableIds: (ctx, ids) => changeableIds(ctx, ids, "delete", documents),
  };
}

/** The document when the caller's read reaches its category and employee; logs why it hides the rest. */
async function findReadable(
  ctx: SecurityContext,
  id: string,
  documents: DocumentRepository,
  logger: Logger,
): Promise<EmployeeDocumentRow | null> {
  const parsed = parseUuid(id);
  const row = parsed ? await documents.findById(parsed) : null;
  if (row && row.employeeId !== null) {
    const scopes = await categoryScopesOf(ctx, documents, "read");
    if (reaches(scopes, row.category, row.employeeId)) {
      return { ...row, employeeId: row.employeeId };
    }
  }
  // A document its category hides carries that category, so a log reader can tell it from a missing id.
  logDocumentRefusal(logger, "NOT_FOUND", {
    documentId: parsed ?? undefined,
    category: row?.category,
  });
  return null;
}

async function readable(
  ctx: SecurityContext,
  id: string,
  documents: DocumentRepository,
  logger: Logger,
): Promise<EmployeeDocumentRow> {
  const row = await findReadable(ctx, id, documents, logger);
  // The refusal is logged once, with the category that hid the document.
  if (!row) throw new ApplicationError("NOT_FOUND", DOCUMENT_NOT_FOUND);
  return row;
}

async function requireCreate(
  ctx: SecurityContext,
  employeeId: string,
  category: string,
  documents: DocumentRepository,
  logger: Logger,
): Promise<void> {
  if (!isInRecordScope(await ctx.recordScope("document", "create"), employeeId)) {
    throw refuseDocument(logger, "FORBIDDEN", CHANGE_REFUSAL, { employeeId });
  }
  const scopes = await categoryScopesOf(ctx, documents, "create");
  // A category no row names is refused by the caller's own category check, not here.
  if (scopes.has(category) && !reaches(scopes, category, employeeId)) {
    throw refuseDocument(logger, "FORBIDDEN", CHANGE_REFUSAL, { employeeId, category });
  }
}

async function requireChange(
  ctx: SecurityContext,
  action: "update" | "delete",
  row: EmployeeDocumentRow,
  toCategory: string | undefined,
  documents: DocumentRepository,
  logger: Logger,
): Promise<void> {
  const scopes = await categoryScopesOf(ctx, documents, action);
  for (const category of [row.category, toCategory]) {
    if (category !== undefined && !reaches(scopes, category, row.employeeId)) {
      throw refuseDocument(logger, "FORBIDDEN", CHANGE_REFUSAL, {
        documentId: row.id,
        employeeId: row.employeeId,
        category,
      });
    }
  }
}

/** The documents the caller may read; a gone one only to a reader of every employee category. */
async function readableIds(
  ctx: SecurityContext,
  ids: readonly string[],
  documents: DocumentRepository,
): Promise<Set<string>> {
  const categories = await documents.findCategories();
  const scopes = await scopesOf(ctx, categories, "read");
  if (readsEveryEmployeeCategory(categories, scopes)) return new Set(ids);
  const rows = await documents.findByIds(ids);
  return new Set(rows.filter((row) => reachesRow(scopes, row)).map(({ id }) => id));
}

async function changeableIds(
  ctx: SecurityContext,
  ids: readonly string[],
  action: "update" | "delete",
  documents: DocumentRepository,
): Promise<Set<string>> {
  const rows = await documents.findByIds(ids);
  const scopes = await categoryScopesOf(ctx, documents, action);
  return new Set(rows.filter((row) => reachesRow(scopes, row)).map(({ id }) => id));
}

async function categoryScopesOf(
  ctx: SecurityContext,
  documents: DocumentRepository,
  action: RecordAction,
): Promise<Map<string, RecordScope>> {
  return scopesOf(ctx, await documents.findCategories(), action);
}

/** Each category's record value scope; a category the caller may not read values in reaches none. */
async function scopesOf(
  ctx: SecurityContext,
  categories: readonly StoredDocumentCategory[],
  action: RecordAction,
): Promise<Map<string, RecordScope>> {
  const scopes = await Promise.all(
    categories.map(
      async ({ key, sensitive }) =>
        [
          key,
          await ctx.recordValueScope("document", action, {
            property: "category",
            value: key,
            sensitive,
          }),
        ] as const,
    ),
  );
  return new Map(scopes);
}

/** Whether the scope reaches an employee's documents in this category; a category with no row reaches none. */
function reaches(scopes: ReadonlyMap<string, RecordScope>, category: string, employeeId: string) {
  return isInRecordScope(scopes.get(category) ?? "none", employeeId);
}

function reachesRow(scopes: ReadonlyMap<string, RecordScope>, row: DocumentRow): boolean {
  return row.employeeId !== null && reaches(scopes, row.category, row.employeeId);
}

function readsEveryEmployeeCategory(
  categories: readonly StoredDocumentCategory[],
  scopes: ReadonlyMap<string, RecordScope>,
): boolean {
  return categories
    .filter(({ kind }) => kind === "EMPLOYEE_DOCUMENTS")
    .every(({ key }) => scopes.get(key) === "all");
}
