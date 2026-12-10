import { ApplicationError, parseUuid, type Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import {
  isInRecordScope,
  type RecordAction,
  type RecordScope,
  type SecurityContext,
  type Subject,
} from "@getbroccoli/sdk/security";

import {
  documentRepository,
  type DocumentRepository,
  type DocumentRow,
  type StoredDocumentCategory,
} from "../db";
import { DOCUMENT_NOT_FOUND, logDocumentRefusal, refuseDocument } from "./documentRefusal";

const CHANGE_REFUSAL = "You cannot change this employee's documents.";
const COMPANY_CHANGE_REFUSAL = "You cannot change company documents.";

/** Whom a record is about: the employee it is about, or "public" for a company document. */
const PUBLIC_SUBJECT: Subject = "public";

/** The document checks of who reads and changes what, by the category and the subject it is about. */
export interface DocumentAccess {
  /** The subjects each category's grants reach for the action, by category key, both kinds. */
  categoryScopes(ctx: SecurityContext, action: RecordAction): Promise<Map<string, RecordScope>>;
  /** The document when the caller may read it; null for a missing, malformed, hidden or unreadable one. */
  findReadable(ctx: SecurityContext, id: string): Promise<DocumentRow | null>;
  /** The document, or the NOT_FOUND refusal that hides one the caller may not read. */
  readable(ctx: SecurityContext, id: string): Promise<DocumentRow>;
  /** Refuses an add in this category the caller's create grants do not reach, nor any create. */
  requireCreate(ctx: SecurityContext, employeeId: string | null, category: string): Promise<void>;
  /** Refuses a change the caller's grants do not reach; a move also needs update in its new category. */
  requireChange(
    ctx: SecurityContext,
    action: "update" | "delete",
    row: DocumentRow,
    toCategory?: string,
  ): Promise<void>;
  /**
   * The ids among these the caller may read; a gone document's id only when the caller's read
   * reaches every category, as its history values then stay shown.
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

/** The document when the caller's read reaches its category and subject; logs why it hides the rest. */
async function findReadable(
  ctx: SecurityContext,
  id: string,
  documents: DocumentRepository,
  logger: Logger,
): Promise<DocumentRow | null> {
  const parsed = parseUuid(id);
  const row = parsed ? await documents.findById(parsed) : null;
  if (row) {
    const scopes = await categoryScopesOf(ctx, documents, "read");
    if (reaches(scopes, row.category, subjectOf(row))) return row;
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
): Promise<DocumentRow> {
  const row = await findReadable(ctx, id, documents, logger);
  // The refusal is logged once, with the category that hid the document.
  if (!row) throw new ApplicationError("NOT_FOUND", DOCUMENT_NOT_FOUND);
  return row;
}

async function requireCreate(
  ctx: SecurityContext,
  employeeId: string | null,
  category: string,
  documents: DocumentRepository,
  logger: Logger,
): Promise<void> {
  const subject = employeeId ?? PUBLIC_SUBJECT;
  const scopes = await categoryScopesOf(ctx, documents, "create");
  // A category no row names is refused by the caller's own category check, not here, and its text
  // is the caller's, so only a stored key is logged (RULE31).
  const known = scopes.has(category);
  const refusalIds = addRefusalIds(employeeId, known ? category : undefined);
  if (![...scopes.values()].some((scope) => isInRecordScope(scope, subject))) {
    throw refuseDocument(logger, "FORBIDDEN", refusalOf(subject), refusalIds);
  }
  if (known && !reaches(scopes, category, subject)) {
    throw refuseDocument(logger, "FORBIDDEN", refusalOf(subject), refusalIds);
  }
}

async function requireChange(
  ctx: SecurityContext,
  action: "update" | "delete",
  row: DocumentRow,
  toCategory: string | undefined,
  documents: DocumentRepository,
  logger: Logger,
): Promise<void> {
  const subject = subjectOf(row);
  const scopes = await categoryScopesOf(ctx, documents, action);
  for (const category of [row.category, toCategory]) {
    if (category !== undefined && !reaches(scopes, category, subject)) {
      throw refuseDocument(logger, "FORBIDDEN", refusalOf(subject), {
        documentId: row.id,
        ...(row.employeeId && { employeeId: row.employeeId }),
        category,
      });
    }
  }
}

/** The documents the caller may read; a gone one only to a reader of every category. */
async function readableIds(
  ctx: SecurityContext,
  ids: readonly string[],
  documents: DocumentRepository,
): Promise<Set<string>> {
  const categories = await documents.findCategories();
  const scopes = await scopesOf(ctx, categories, "read");
  if (readsEveryCategory(categories, scopes)) return new Set(ids);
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

/** Whether the scope reaches a document of this subject in this category; a category with no row reaches none. */
function reaches(scopes: ReadonlyMap<string, RecordScope>, category: string, subject: Subject) {
  return isInRecordScope(scopes.get(category) ?? "none", subject);
}

function reachesRow(scopes: ReadonlyMap<string, RecordScope>, row: DocumentRow): boolean {
  return reaches(scopes, row.category, subjectOf(row));
}

function subjectOf(row: DocumentRow): Subject {
  return row.employeeId ?? PUBLIC_SUBJECT;
}

function refusalOf(subject: Subject): string {
  return subject === PUBLIC_SUBJECT ? COMPANY_CHANGE_REFUSAL : CHANGE_REFUSAL;
}

/** The ids an add refusal names; a company document has no employee (RULE31). */
function addRefusalIds(employeeId: string | null, category: string | undefined) {
  return { ...(employeeId && { employeeId }), ...(category !== undefined && { category }) };
}

function readsEveryCategory(
  categories: readonly StoredDocumentCategory[],
  scopes: ReadonlyMap<string, RecordScope>,
): boolean {
  return categories.every(({ key }) => scopes.get(key) === "all");
}
