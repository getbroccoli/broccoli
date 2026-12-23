import { ApplicationError, parseUuid, type Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import { recordPropertyReach } from "@getbroccoli/sdk/records";
import { isInRecordScope, type SecurityContext, type Subject } from "@getbroccoli/sdk/security";

import {
  documentFolderRepository,
  documentCategoryRepository,
  documentRepository,
  type DocumentFolderRow,
  type DocumentRow,
} from "../db";
import { COMPANY_DOCUMENT_SUBJECT, keepsCategories } from "../domain";
import {
  DOCUMENT_NOT_FOUND,
  FOLDER_NOT_FOUND,
  logDocumentRefusal,
  refuseDocument,
  type DocumentRefusalIds,
} from "./documentRefusal";
import { employeeCategories } from "./documentList";
import { documentProperty } from "./documentRecordType";
import { findVisibilities } from "./documentSharing";

const CHANGE_REFUSAL = "You cannot change this employee's documents.";
const COMPANY_CHANGE_REFUSAL = "You cannot change company documents.";

/** The document checks of who reads and changes what, by the category and the subject it is about. */
export interface DocumentAccess {
  /** The document when the caller may read it; null for a missing, malformed, hidden or unreadable one. */
  findReadable(ctx: SecurityContext, id: string): Promise<DocumentRow | null>;
  /** The document, or the NOT_FOUND refusal that hides one the caller may not read. */
  readable(ctx: SecurityContext, id: string): Promise<DocumentRow>;
  /**
   * Whether the caller decides who sees each file of the category, as someone who changes all of
   * them does; nobody does while the company keeps documents without categories.
   */
  choosesVisibility(ctx: SecurityContext): Promise<(category: string) => boolean>;
  /** Refuses a choice of who sees a file by anyone else. */
  requireVisibilityChoice(
    ctx: SecurityContext,
    category: string,
    ids: DocumentRefusalIds,
  ): Promise<void>;
  /** Refuses an add in this category the caller's create grants do not reach, nor any create. */
  requireCreate(ctx: SecurityContext, employeeId: string | null, category: string): Promise<void>;
  /** Refuses a change the caller's grants do not reach; a move also needs update in its new category. */
  requireChange(
    ctx: SecurityContext,
    action: "update" | "delete",
    row: DocumentRow,
    toCategory?: string,
  ): Promise<void>;
  /** The folder when the caller may read it; null for a missing, malformed or unreadable one. */
  findReadableFolder(ctx: SecurityContext, id: string): Promise<DocumentFolderRow | null>;
  /** The folder, or the NOT_FOUND refusal that hides one the caller may not read. */
  readableFolder(ctx: SecurityContext, id: string): Promise<DocumentFolderRow>;
  /** What the caller may do to each folder; reads their grants once for many folders. */
  folderAccess(ctx: SecurityContext): Promise<(folder: DocumentFolderRow) => FolderAccess>;
  /** Refuses a folder change the caller's grants in its category do not reach. */
  requireFolderChange(
    ctx: SecurityContext,
    action: "update" | "delete",
    folder: DocumentFolderRow,
  ): Promise<void>;
}

/** Whether the caller may rename or move a folder, and delete it. */
export interface FolderAccess {
  canUpdate: boolean;
  canDelete: boolean;
}

export function createDocumentAccess({
  orm,
  logger,
}: {
  orm: Orm;
  logger: Logger;
}): DocumentAccess {
  const property = documentProperty(orm);
  const choosesVisibility: DocumentAccess["choosesVisibility"] = async (ctx) => {
    const [reach, categories] = await Promise.all([
      recordPropertyReach(ctx, property, "document", "update"),
      employeeCategories(orm),
    ]);
    // Without categories every employee file has the same access, so nobody chooses it per file.
    const chosen = keepsCategories(categories);
    return (category) => chosen && reach.scopeOf(category) === "all";
  };
  return {
    findReadable: (ctx, id) => findReadable(ctx, id, orm, property, logger),
    readable: (ctx, id) => readable(ctx, id, orm, property, logger),
    choosesVisibility,
    requireVisibilityChoice: async (ctx, category, ids) => {
      if ((await choosesVisibility(ctx))(category)) return;
      throw refuseDocument(logger, "FORBIDDEN", CHANGE_REFUSAL, { action: "update", ...ids });
    },
    requireCreate: (ctx, employeeId, category) =>
      requireCreate(ctx, employeeId, category, property, logger),
    requireChange: (ctx, action, row, toCategory) =>
      requireReach(ctx, action, subjectOf(row), [row.category, toCategory], property, logger, {
        documentId: row.id,
        employeeId: row.employeeId,
      }),
    findReadableFolder: (ctx, id) => findReadableFolder(ctx, id, orm, property),
    readableFolder: async (ctx, id) => {
      const folder = await findReadableFolder(ctx, id, orm, property);
      if (folder) return folder;
      throw refuseDocument(logger, "NOT_FOUND", FOLDER_NOT_FOUND, {
        action: "read",
        folderId: parseUuid(id) ?? undefined,
      });
    },
    folderAccess: async (ctx) => {
      const [mayRead, update, remove] = await Promise.all([
        folderReader(ctx, orm, property),
        recordPropertyReach(ctx, property, "document", "update"),
        recordPropertyReach(ctx, property, "document", "delete"),
      ]);
      // A folder can show only for a file shared inside it; its reader may not change it.
      return (folder) => ({
        canUpdate:
          mayRead(folder) && isInRecordScope(update.scopeOf(folder.category), subjectOf(folder)),
        canDelete:
          mayRead(folder) && isInRecordScope(remove.scopeOf(folder.category), subjectOf(folder)),
      });
    },
    requireFolderChange: (ctx, action, folder) =>
      requireReach(ctx, action, subjectOf(folder), [folder.category], property, logger, {
        folderId: folder.id,
        employeeId: folder.employeeId,
      }),
  };
}

/** The document when the caller's read reaches its category and subject; logs why it hides the rest. */
async function findReadable(
  ctx: SecurityContext,
  id: string,
  orm: Orm,
  property: ReturnType<typeof documentProperty>,
  logger: Logger,
): Promise<DocumentRow | null> {
  const parsed = parseUuid(id);
  const row = parsed ? await documentRepository(orm).findById(parsed) : null;
  if (row) {
    const reach = await recordPropertyReach(ctx, property, "document", "read");
    const sharing = (await findVisibilities(orm, [row])).get(row.id);
    if (isInRecordScope(reach.sharedScopeOf(row.category, sharing), subjectOf(row))) return row;
    logDocumentRefusal(logger, "NOT_FOUND", {
      action: "read",
      documentId: row.id,
      ...(reach.values.some(({ value }) => value === row.category)
        ? { category: row.category }
        : { valueStatus: "unregistered" }),
    });
  } else {
    logDocumentRefusal(logger, "NOT_FOUND", { action: "read", documentId: parsed ?? undefined });
  }
  return null;
}

async function findReadableFolder(
  ctx: SecurityContext,
  id: string,
  orm: Orm,
  property: ReturnType<typeof documentProperty>,
): Promise<DocumentFolderRow | null> {
  const parsed = parseUuid(id);
  const folder = parsed ? await documentFolderRepository(orm).findById(parsed) : null;
  if (!folder) return null;
  return (await folderReader(ctx, orm, property))(folder) ? folder : null;
}

/** Whether the caller reads a folder: as new files in its category are shared. */
async function folderReader(
  ctx: SecurityContext,
  orm: Orm,
  property: ReturnType<typeof documentProperty>,
): Promise<(folder: DocumentFolderRow) => boolean> {
  const [reach, categories] = await Promise.all([
    recordPropertyReach(ctx, property, "document", "read"),
    documentCategoryRepository(orm).findCategories(),
  ]);
  const visibilities = new Map(categories.map(({ key, visibility }) => [key, visibility]));
  return (folder) => {
    const scope = reach.sharedScopeOf(folder.category, visibilities.get(folder.category));
    return isInRecordScope(scope, subjectOf(folder));
  };
}

async function readable(
  ctx: SecurityContext,
  id: string,
  orm: Orm,
  property: ReturnType<typeof documentProperty>,
  logger: Logger,
): Promise<DocumentRow> {
  const row = await findReadable(ctx, id, orm, property, logger);
  // The refusal is logged once, with the category that hid the document.
  if (!row) throw new ApplicationError("NOT_FOUND", DOCUMENT_NOT_FOUND);
  return row;
}

async function requireCreate(
  ctx: SecurityContext,
  employeeId: string | null,
  category: string,
  property: ReturnType<typeof documentProperty>,
  logger: Logger,
): Promise<void> {
  const subject = employeeId ?? COMPANY_DOCUMENT_SUBJECT;
  const reach = await recordPropertyReach(ctx, property, "document", "create");
  const reachesSubject = reach.values.some(({ scope }) => isInRecordScope(scope, subject));
  // A category no row names is refused by the caller's own category check, not here, and its text
  // is the caller's, so only a stored key is logged (RULE31).
  const known = reach.values.some(({ value }) => value === category);
  if (!reachesSubject || (known && !isInRecordScope(reach.scopeOf(category), subject))) {
    throw refuseDocument(logger, "FORBIDDEN", refusalOf(subject), {
      action: "create",
      employeeId,
      ...(known ? { category } : { valueStatus: "unregistered" }),
    });
  }
}

async function requireReach(
  ctx: SecurityContext,
  action: "update" | "delete",
  subject: Subject,
  categories: (string | undefined)[],
  property: ReturnType<typeof documentProperty>,
  logger: Logger,
  ids: DocumentRefusalIds,
): Promise<void> {
  const reach = await recordPropertyReach(ctx, property, "document", action);
  for (const category of categories) {
    if (category !== undefined && !isInRecordScope(reach.scopeOf(category), subject)) {
      throw refuseDocument(logger, "FORBIDDEN", refusalOf(subject), {
        action,
        ...ids,
        ...(reach.values.some(({ value }) => value === category)
          ? { category }
          : { valueStatus: "unregistered" }),
      });
    }
  }
}

function subjectOf(row: { employeeId: string | null }): Subject {
  return row.employeeId ?? COMPANY_DOCUMENT_SUBJECT;
}

function refusalOf(subject: Subject): string {
  return subject === COMPANY_DOCUMENT_SUBJECT ? COMPANY_CHANGE_REFUSAL : CHANGE_REFUSAL;
}
