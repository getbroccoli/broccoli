import { ApplicationError, invalidInput, parseUuid, type Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  isListViewNameTaken,
  listViewRepository,
  type ListViewRepository,
  type StoredListView,
} from "../db";
import { parseListViewChips, parseListViewName } from "./listViewInput";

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
      return (await repository.list(userId, listId)).map(present);
    },
    save: async (ctx, input) => {
      const userId = userIdOf(ctx);
      try {
        return await saveListView(repository, logger, userId, input);
      } catch (error) {
        const refusal = isListViewNameTaken(error) ? takenName() : error;
        if (refusal instanceof ApplicationError && refusal.code === "INVALID_INPUT") {
          const fieldError = refusal.fieldErrors[0];
          logger.warn(
            {
              userId,
              listId: input.listId,
              action: "save",
              code: refusal.code,
              field: fieldError?.field,
              reason: fieldError?.code ?? refusal.code,
            },
            "List view save refused",
          );
        }
        throw refusal;
      }
    },
    delete: async (ctx, input) => {
      const userId = userIdOf(ctx);
      try {
        return await deleteListView(repository, logger, userId, input);
      } catch (error) {
        if (error instanceof ApplicationError && error.code === "INVALID_INPUT") {
          const fieldError = error.fieldErrors[0];
          logger.warn(
            {
              userId,
              listId: input.listId,
              action: "delete",
              code: error.code,
              field: fieldError?.field,
              reason: fieldError?.code ?? error.code,
            },
            "List view delete refused",
          );
        }
        throw error;
      }
    },
    restoreBuiltIns: async (ctx, listId) => {
      const userId = userIdOf(ctx);
      const removed = await repository.deleteBuiltIns(userId, listId);
      const ordered = [...removed].sort(
        (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id),
      );
      for (const row of ordered) {
        logger.info(
          { userId, listId, viewId: row.id, builtIn: row.builtIn, action: "restore" },
          "List view restored",
        );
      }
      if (ordered.length === 0) {
        logger.info({ userId, listId, action: "restore", restored: 0 }, "List views restored");
      }
      return ordered.map(({ id }) => id);
    },
  };
}

async function saveListView(
  repository: ListViewRepository,
  logger: Logger,
  userId: string,
  input: SaveListViewInput,
): Promise<ListView> {
  const name = parseListViewName(input.name);
  const chips = parseListViewChips(input.chips);
  if (input.id != null && input.builtIn != null) {
    throw invalidInput([{ field: "id", code: "invalid" }]);
  }
  if (input.id != null) {
    const id = uuidOf(input.id);
    const existing = await repository.findById(userId, input.listId, id);
    if (!existing) throw notFound();
    await ensureNameFree(repository, userId, input.listId, name, existing.id);
    const row = await repository.update(existing.id, { name, chips, hidden: false });
    if (!row) throw notFound();
    logSaved(logger, userId, input.listId, existing, row);
    return present(row);
  }
  if (input.builtIn != null) {
    return saveBuiltInView(repository, logger, userId, input.listId, input.builtIn, name, chips);
  }
  await ensureNameFree(repository, userId, input.listId, name);
  const row = await repository.insert({
    userId,
    listId: input.listId,
    builtIn: null,
    name,
    hidden: false,
    chips,
  });
  logger.info(
    { userId, listId: input.listId, viewId: row.id, action: "create" },
    "List view saved",
  );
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
  await ensureNameFree(repository, userId, listId, name, existing?.id);
  const row = existing
    ? await repository.update(existing.id, { name, chips, hidden: false })
    : await repository.insert({ userId, listId, builtIn, name, hidden: false, chips });
  if (!row) throw notFound();
  if (existing) logSaved(logger, userId, listId, existing, row);
  else logger.info({ userId, listId, viewId: row.id, action: "create" }, "List view saved");
  return present(row);
}

async function deleteListView(
  repository: ListViewRepository,
  logger: Logger,
  userId: string,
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
    const removed = await repository.deleteById(userId, input.listId, id);
    if (!removed) throw notFound();
    logger.info(
      { userId, listId: input.listId, viewId: removed.id, action: "delete" },
      "List view deleted",
    );
    return { deletedViewId: removed.id, listView: null };
  }
  const existing = await repository.findByBuiltIn(userId, input.listId, input.builtIn!);
  const row = existing
    ? await repository.update(existing.id, { hidden: true, chips: null })
    : await repository.insert({
        userId,
        listId: input.listId,
        builtIn: input.builtIn!,
        name: null,
        hidden: true,
        chips: null,
      });
  if (!row) throw notFound();
  logger.info(
    { userId, listId: input.listId, viewId: row.id, builtIn: row.builtIn, action: "hide" },
    "List view hidden",
  );
  return { deletedViewId: null, listView: present(row) };
}

async function ensureNameFree(
  repository: ListViewRepository,
  userId: string,
  listId: string,
  name: string,
  exceptId?: string,
): Promise<void> {
  if (await repository.findByName(userId, listId, name, exceptId)) throw takenName();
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
