import { ApplicationError, parseUuid, type Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import { isInRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { documentRepository, type DocumentRow } from "../db";

const DOCUMENT_NOT_FOUND = "Document not found.";
const CHANGE_REFUSAL = "You cannot change this employee's documents.";

/** A document row whose employee this build's service handles; every row it reads has one. */
type EmployeeDocumentRow = DocumentRow & { employeeId: string };

/** Why a document request was refused. */
type RefusalCode = "FORBIDDEN" | "INVALID_INPUT" | "NOT_FOUND";

/** The identifiers a refusal names: ids only, never a name or a document's content (RULE31). */
interface RefusalIds {
  documentId?: string;
  employeeId?: string;
  field?: string;
}

/** The document when the caller may read it; null for a missing, malformed or unreadable one. */
export async function findReadableDocument(
  ctx: SecurityContext,
  id: string,
  orm: Orm,
  logger: Logger,
): Promise<EmployeeDocumentRow | null> {
  const parsed = parseUuid(id);
  const row = parsed ? await documentRepository(orm).findById(parsed) : null;
  if (row && row.employeeId !== null && (await canRead(ctx, row.employeeId))) {
    return { ...row, employeeId: row.employeeId };
  }
  logRefusal(logger, "NOT_FOUND", { documentId: parsed ?? undefined });
  return null;
}

/** The document, or the NOT_FOUND refusal that hides one the caller may not read. */
export async function readableDocument(
  ctx: SecurityContext,
  id: string,
  orm: Orm,
  logger: Logger,
): Promise<EmployeeDocumentRow> {
  const row = await findReadableDocument(ctx, id, orm, logger);
  if (!row) throw new ApplicationError("NOT_FOUND", DOCUMENT_NOT_FOUND);
  return row;
}

export async function requireCreate(
  ctx: SecurityContext,
  employeeId: string | null,
  logger: Logger,
): Promise<void> {
  if (!employeeId || !isInRecordScope(await ctx.recordScope("document", "create"), employeeId)) {
    throw refuse(logger, "FORBIDDEN", CHANGE_REFUSAL, { employeeId: employeeId ?? undefined });
  }
}

/** FORBIDDEN when the caller reads the document but may not change it, as the slice's refusals say. */
export async function requireChange(
  ctx: SecurityContext,
  action: "update" | "delete",
  row: EmployeeDocumentRow,
  logger: Logger,
): Promise<void> {
  if (!isInRecordScope(await ctx.recordScope("document", action), row.employeeId)) {
    throw refuse(logger, "FORBIDDEN", CHANGE_REFUSAL, {
      documentId: row.id,
      employeeId: row.employeeId,
    });
  }
}

/** Logs a refusal with its identifiers, never a name or a document's content. */
export function logRefusal(logger: Logger, code: RefusalCode, ids: RefusalIds): void {
  logger.warn({ reason: code, ...ids }, "Document refused");
}

/** The refusal a caller sees, logged with the identifiers it named. */
export function refuse(
  logger: Logger,
  code: RefusalCode,
  message: string,
  ids: RefusalIds,
): ApplicationError {
  logRefusal(logger, code, ids);
  return new ApplicationError(code, message);
}

async function canRead(ctx: SecurityContext, employeeId: string): Promise<boolean> {
  return isInRecordScope(await ctx.recordScope("document", "read"), employeeId);
}
