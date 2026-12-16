import { ApplicationError, invalidInput, parseUuid, type Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  isListViewNameTaken,
  listViewRepository,
  type ListViewRepository,
  type StoredListView,
} from "../db";
import { parseBuiltIn, parseListId, parseListViewChips, parseListViewName } from "./listViewInput";

/** One person's saved view of a record list. */
export interface ListView {
  id: string;
  listId: string;
  builtIn: string | null;
  name: string | null;
  hidden: boolean;
  chips: unknown;
}

export interface SaveListViewInput {
  listId: string;
  id?: string | null;
  builtIn?: string | null;
  name: string;
  chips: unknown;
}

export interface DeleteListViewInput {
  listId: string;
  id?: string | null;
  builtIn?: string | null;
}

/** The signed-in person's saved list views, scoped by person and list. */
export interface ListViewService {
  list: (ctx: SecurityContext, listId: string) => Promise<ListView[]>;
  save: (ctx: SecurityContext, input: SaveListViewInput) => Promise<ListView>;
  delete: (
    ctx: SecurityContext,
    input: DeleteListViewInput,
  ) => Promise<{ deletedViewId: string | null; listView: ListView | null }>;
  restoreBuiltIns: (ctx: SecurityContext, listId: string) => Promise<string[]>;
}

export function createListViewService({
  orm,
  logger,
}: {
  orm: Orm;
  logger: Logger;
}): ListViewService {
  const repository = listViewRepository(orm);
  return {
    list: async (ctx, listId) => {
      const userId = userIdOf(ctx);
      try {
        const checked = parseListId(listId);
        return (await repository.list(userId, checked)).map(present);
      } catch (error) {
        warnRefused(logger, { userId }, "list", error);
        throw error;
      }
    },
    save: async (ctx, input) => {
      const userId = userIdOf(ctx);
      let listId: string | undefined;
      try {
        listId = parseListId(input.listId);
        return await saveListView(repository, logger, userId, listId, input);
      } catch (error) {
        const refusal = isListViewNameTaken(error) ? takenName() : error;
        warnRefused(logger, { userId, ...(listId ? { listId } : {}) }, "save", refusal);
        throw refusal;
      }
    },
    delete: async (ctx, input) => {
      const userId = userIdOf(ctx);
      let listId: string | undefined;
      try {
        listId = parseListId(input.listId);
        return await deleteListView(repository, logger, userId, listId, input);
      } catch (error) {
        warnRefused(logger, { userId, ...(listId ? { listId } : {}) }, "delete", error);
        throw error;
      }
    },
    restoreBuiltIns: async (ctx, listId) => {
      const userId = userIdOf(ctx);
      try {
        const checked = parseListId(listId);
        const removed = await repository.deleteBuiltIns(userId, checked);
        const ordered = [...removed].sort(
          (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id),
        );
        for (const row of ordered) {
          logger.info(
            { userId, listId: checked, viewId: row.id, builtIn: row.builtIn, action: "restore" },
            "List view restored",
          );
        }
        if (ordered.length === 0) {
          logger.info(
            { userId, listId: checked, action: "restore", restored: 0 },
            "List views restored",
          );
        }
        return ordered.map(({ id }) => id);
      } catch (error) {
        warnRefused(logger, { userId }, "restore", error);
        throw error;
      }
    },
  };
}

async function saveListView(
  repository: ListViewRepository,
  logger: Logger,
  userId: string,
  listId: string,
  input: SaveListViewInput,
): Promise<ListView> {
  const name = parseListViewName(input.name);
  const chips = parseListViewChips(input.chips);
  if (input.id != null && input.builtIn != null) {
    throw invalidInput([{ field: "id", code: "invalid" }]);
  }
  if (input.id != null) {
    const id = uuidOf(input.id);
    const existing = await repository.findById(userId, listId, id);
    if (!existing) throw notFound();
    const row = await repository.update(existing.id, { name, chips, hidden: false });
    if (!row) throw notFound();
    logSaved(logger, userId, listId, existing, row);
    return present(row);
  }
  if (input.builtIn != null) {
    return saveBuiltInView(
      repository,
      logger,
      userId,
      listId,
      parseBuiltIn(input.builtIn),
      name,
      chips,
    );
  }
  const row = await repository.insert({
    userId,
    listId,
    builtIn: null,
    name,
    hidden: false,
    chips,
  });
  logger.info({ userId, listId, viewId: row.id, action: "create" }, "List view saved");
  return present(row);
}

async function saveBuiltInView(
  repository: ListViewRepository,
  logger: Logger,
  userId: string,
  listId: string,
  builtIn: string,
  name: string,
  chips: unknown[],
): Promise<ListView> {
  const existing = await repository.findByBuiltIn(userId, listId, builtIn);
  const row = await repository.upsertBuiltIn({ userId, listId, builtIn, name, chips });
  if (existing) logSaved(logger, userId, listId, existing, row);
  else logger.info({ userId, listId, viewId: row.id, action: "create" }, "List view saved");
  return present(row);
}

async function deleteListView(
  repository: ListViewRepository,
  logger: Logger,
  userId: string,
  listId: string,
  input: DeleteListViewInput,
): Promise<{ deletedViewId: string | null; listView: ListView | null }> {
  if (input.id != null && input.builtIn != null) {
    throw invalidInput([{ field: "id", code: "invalid" }]);
  }
  if (input.id == null && input.builtIn == null) {
    throw invalidInput([{ field: "id", code: "required" }]);
  }
  if (input.id != null) {
    const id = uuidOf(input.id);
    const existing = await repository.findById(userId, listId, id);
    if (!existing) throw notFound();
    if (existing.hidden && existing.builtIn !== null) {
      throw invalidInput([{ field: "id", code: "invalid" }]);
    }
    const removed = await repository.deleteById(userId, listId, id);
    if (!removed) throw notFound();
    logger.info({ userId, listId, viewId: removed.id, action: "delete" }, "List view deleted");
    return { deletedViewId: removed.id, listView: null };
  }
  const row = await repository.hideBuiltIn(userId, listId, parseBuiltIn(input.builtIn!));
  logger.info(
    { userId, listId, viewId: row.id, builtIn: row.builtIn, action: "hide" },
    "List view hidden",
  );
  return { deletedViewId: null, listView: present(row) };
}

function logSaved(
  logger: Logger,
  userId: string,
  listId: string,
  existing: StoredListView,
  row: StoredListView,
): void {
  if (existing.name !== row.name) {
    logger.info(
      { userId, listId, viewId: row.id, builtIn: row.builtIn, action: "rename" },
      "List view saved",
    );
  }
  if (JSON.stringify(existing.chips) !== JSON.stringify(row.chips)) {
    logger.debug(
      { userId, listId, viewId: row.id, builtIn: row.builtIn, action: "chips" },
      "List view chips saved",
    );
  }
}

function userIdOf(ctx: SecurityContext): string {
  if (!ctx.user) throw new ApplicationError("UNAUTHENTICATED", "Sign in to continue.");
  return ctx.user.userId;
}

function warnRefused(
  logger: Logger,
  ids: { userId: string; listId?: string },
  action: "list" | "save" | "delete" | "restore",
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

function uuidOf(id: string): string {
  const uuid = parseUuid(id);
  if (!uuid) throw notFound();
  return uuid;
}

function present(row: StoredListView): ListView {
  return {
    id: row.id,
    listId: row.listId,
    builtIn: row.builtIn,
    name: row.name,
    hidden: row.hidden,
    chips: row.chips ?? null,
  };
}

function takenName() {
  const message = "You already have a view with this name.";
  return new ApplicationError("INVALID_INPUT", message, [
    { field: "name", code: "taken", message },
  ]);
}

function notFound() {
  return new ApplicationError("NOT_FOUND", "View not found.");
}
