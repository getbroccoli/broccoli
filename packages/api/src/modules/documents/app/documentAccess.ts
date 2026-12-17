import { ApplicationError, parseUuid, type Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import { recordPropertyReach } from "@getbroccoli/sdk/records";
import { isInRecordScope, type SecurityContext, type Subject } from "@getbroccoli/sdk/security";

import { documentRepository, type DocumentRepository, type DocumentRow } from "../db";
import { COMPANY_DOCUMENT_SUBJECT } from "../domain";
import { DOCUMENT_NOT_FOUND, logDocumentRefusal, refuseDocument } from "./documentRefusal";
import { documentProperty } from "./documentRecordType";

const CHANGE_REFUSAL = "You cannot change this employee's documents.";
const COMPANY_CHANGE_REFUSAL = "You cannot change company documents.";

/** The document checks of who reads and changes what, by the category and the subject it is about. */
export interface DocumentAccess {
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
}

export function createDocumentAccess({
  orm,
  logger,
}: {
  orm: Orm;
  logger: Logger;
}): DocumentAccess {
  const documents = documentRepository(orm);
  const property = documentProperty(orm);
  return {
    findReadable: (ctx, id) => findReadable(ctx, id, documents, property, logger),
    readable: (ctx, id) => readable(ctx, id, documents, property, logger),
    requireCreate: (ctx, employeeId, category) =>
      requireCreate(ctx, employeeId, category, property, logger),
    requireChange: (ctx, action, row, toCategory) =>
      requireChange(ctx, action, row, toCategory, property, logger),
  };
}

/** The document when the caller's read reaches its category and subject; logs why it hides the rest. */
async function findReadable(
  ctx: SecurityContext,
  id: string,
  documents: DocumentRepository,
  property: ReturnType<typeof documentProperty>,
  logger: Logger,
): Promise<DocumentRow | null> {
  const parsed = parseUuid(id);
  const row = parsed ? await documents.findById(parsed) : null;
  if (row) {
    const reach = await recordPropertyReach(ctx, property, "document", "read");
    if (isInRecordScope(reach.scopeOf(row.category), subjectOf(row))) return row;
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

async function readable(
  ctx: SecurityContext,
  id: string,
  documents: DocumentRepository,
  property: ReturnType<typeof documentProperty>,
  logger: Logger,
): Promise<DocumentRow> {
  const row = await findReadable(ctx, id, documents, property, logger);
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

async function requireChange(
  ctx: SecurityContext,
  action: "update" | "delete",
  row: DocumentRow,
  toCategory: string | undefined,
  property: ReturnType<typeof documentProperty>,
  logger: Logger,
): Promise<void> {
  const subject = subjectOf(row);
  const reach = await recordPropertyReach(ctx, property, "document", action);
  for (const category of [row.category, toCategory]) {
    if (category !== undefined && !isInRecordScope(reach.scopeOf(category), subject)) {
      throw refuseDocument(logger, "FORBIDDEN", refusalOf(subject), {
        action,
        documentId: row.id,
        employeeId: row.employeeId,
        ...(reach.values.some(({ value }) => value === category)
          ? { category }
          : { valueStatus: "unregistered" }),
      });
    }
  }
}

function subjectOf(row: DocumentRow): Subject {
  return row.employeeId ?? COMPANY_DOCUMENT_SUBJECT;
}

function refusalOf(subject: Subject): string {
  return subject === COMPANY_DOCUMENT_SUBJECT ? COMPANY_CHANGE_REFUSAL : CHANGE_REFUSAL;
}
