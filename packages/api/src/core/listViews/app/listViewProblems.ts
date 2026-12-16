import { ApplicationError, parseUuid, type Logger } from "@getbroccoli/sdk";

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
  existing: ListViewMeta & { chips?: unknown },
  row: StoredListView,
): void {
  if (existing.name !== row.name) {
    logger.info(
      { userId, listId, viewId: row.id, builtIn: row.builtIn, action: "rename" },
      "List view saved",
    );
  }
  if (
    logger.isLevelEnabled("debug") &&
    "chips" in existing &&
    JSON.stringify(existing.chips) !== JSON.stringify(row.chips)
  ) {
    logger.debug(
      { userId, listId, viewId: row.id, builtIn: row.builtIn, action: "chips" },
      "List view chips saved",
    );
  }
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
  return new ApplicationError("NOT_FOUND", "View not found.");
}

export function tooManyViews() {
  const message = `You can keep at most ${MAX_LIST_VIEWS} saved views for a list.`;
  return new ApplicationError("INVALID_INPUT", message, [
    { field: "listId", code: "too_many", message },
  ]);
}
