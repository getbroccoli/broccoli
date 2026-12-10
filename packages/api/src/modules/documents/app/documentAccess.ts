import { ApplicationError, parseUuid, type Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import { isInRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { documentRepository, type DocumentRow } from "../db";

const DOCUMENT_NOT_FOUND = "Document not found.";
export const CHANGE_REFUSAL = "You cannot change this employee's documents.";

/** A document row whose employee this build's service handles; every row it reads has one. */
export type EmployeeDocumentRow = DocumentRow & { employeeId: string };

/** The document when the caller may read it; NOT_FOUND for a missing, malformed or unreadable one. */
export async function readableDocument(
  ctx: SecurityContext,
  id: string,
  orm: Orm,
  logger: Logger,
): Promise<EmployeeDocumentRow> {
  const parsed = parseUuid(id);
  const row = parsed ? await documentRepository(orm).findById(parsed) : null;
  if (!row || row.employeeId === null || !(await canRead(ctx, row.employeeId))) {
    throw refuse(logger, "NOT_FOUND", DOCUMENT_NOT_FOUND, { documentId: parsed ?? undefined });
  }
  return { ...row, employeeId: row.employeeId };
}

export async function canRead(ctx: SecurityContext, employeeId: string): Promise<boolean> {
  return isInRecordScope(await ctx.recordScope("document", "read"), employeeId);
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

/** The refusal a caller sees, logged with the identifiers it named, never a name or content. */
export function refuse(
  logger: Logger,
  code: "FORBIDDEN" | "NOT_FOUND",
  message: string,
  ids: { documentId?: string; employeeId?: string },
): ApplicationError {
  logger.warn({ reason: code, ...ids }, "Document refused");
  return new ApplicationError(code, message);
}
