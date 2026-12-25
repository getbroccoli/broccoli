import { ApplicationError, parseUuid, type Logger } from "@getbroccoli/sdk";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { ListViewMeta, StoredListView } from "../db";
import { MAX_LIST_VIEWS } from "./listViewInput";

/** Refused and recorded list-view outcomes, with identifiers only in logs. */
export function warnRefused(
  logger: Logger,
  ids: { userId: string; listId?: string },
  action: "list" | "save" | "delete" | "restore" | "reorder",
  error: unknown,
): void {
  if (!(error instanceof ApplicationError) || error.code !== "INVALID_INPUT") return;
  const fieldError = error.fieldErrors[0];
  logger.warn(
    {
      ...ids,
      action,
      code: error.code,
      field: fieldError?.field,
      reason: fieldError?.code ?? error.code,
    },
    `List view ${action} refused`,
  );
}

export function logSaved(
  logger: Logger,
  userId: string,
  listId: string,
  existing: ListViewMeta & Partial<StoredListView>,
  row: StoredListView,
): void {
  if (existing.name !== row.name) {
    logger.info(
      { userId, listId, viewId: row.id, builtIn: row.builtIn, action: "rename" },
      "List view saved",
    );
  }
  if (!logger.isLevelEnabled("debug")) return;
  for (const part of ["chips", "layout"] as const) {
    if (!(part in existing) || JSON.stringify(existing[part]) === JSON.stringify(row[part])) {
      continue;
    }
    logger.debug(
      { userId, listId, viewId: row.id, builtIn: row.builtIn, action: part },
      `List view ${part} saved`,
    );
  }
}

export function userIdOf(ctx: SecurityContext): string {
  if (!ctx.user) throw new ApplicationError("UNAUTHENTICATED", "Sign in to continue.");
  return ctx.user.userId;
}

export function uuidOf(id: string): string {
  const uuid = parseUuid(id);
  if (!uuid) throw notFound();
  return uuid;
}

export function takenName() {
  const message = "You already have a view with this name.";
  return new ApplicationError("INVALID_INPUT", message, [
    { field: "name", code: "taken", message },
  ]);
}

export function notFound() {
  return new ApplicationError("NOT_FOUND", "This view no longer exists.");
}

export function tooManyViews() {
  const message = `You can keep at most ${MAX_LIST_VIEWS} saved views for a list.`;
  return new ApplicationError("INVALID_INPUT", message, [
    { field: "listId", code: "too_many", message },
  ]);
}
