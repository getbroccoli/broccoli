import { invalidInput, type Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  isListViewNameTaken,
  listViewRepository,
  type ListViewLayout,
  type ListViewRepository,
  type StoredListView,
} from "../db";
import {
  MAX_LIST_VIEWS,
  parseBasedOn,
  parseBuiltIn,
  parseListId,
  parseListViewIds,
  parseListViewChips,
  parseListViewLayout,
  parseListViewName,
} from "./listViewInput";
import {
  logSaved,
  notFound,
  takenName,
  tooManyViews,
  userIdOf,
  uuidOf,
  warnRefused,
} from "./listViewProblems";

/** One person's saved view of a record list. */
export interface ListView {
  id: string;
  listId: string;
  builtIn: string | null;
  basedOn: string | null;
  name: string | null;
  hidden: boolean;
  position: number;
  chips: unknown;
  layout: ListViewLayout | null;
}

export interface SaveListViewInput {
  listId: string;
  id?: string | null;
  builtIn?: string | null;
  /** The module view a new own view copies; only a create takes it. */
  basedOn?: string | null;
  name: string;
  chips: unknown;
  /** Left out, the view keeps the layout it has. */
  layout?: unknown;
}

export interface DeleteListViewInput {
  listId: string;
  id?: string | null;
  builtIn?: string | null;
}

export interface ReorderListViewsInput {
  listId: string;
  ids: readonly string[];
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
  reorder: (ctx: SecurityContext, input: ReorderListViewsInput) => Promise<ListView[]>;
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
    reorder: async (ctx, input) => {
      const userId = userIdOf(ctx);
      let listId: string | undefined;
      try {
        listId = parseListId(input.listId);
        const ids = parseListViewIds(input.ids);
        const rows = await repository.reorder(userId, listId, ids);
        if (!rows) throw invalidInput([{ field: "ids", code: "invalid" }]);
        logger.info({ userId, listId, action: "reorder", viewIds: ids }, "List views reordered");
        return rows.map(present);
      } catch (error) {
        warnRefused(logger, { userId, ...(listId ? { listId } : {}) }, "reorder", error);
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
  const layout = parseListViewLayout(input.layout);
  if (input.id != null && input.builtIn != null) {
    throw invalidInput([{ field: "id", code: "invalid" }]);
  }
  const basedOn = parseBasedOn(input);
  if (input.id != null) {
    return updateExistingView(repository, logger, {
      userId,
      listId,
      id: uuidOf(input.id),
      name,
      chips,
      layout,
    });
  }
  if (input.builtIn != null) {
    return saveBuiltInView(repository, logger, {
      userId,
      listId,
      builtIn: parseBuiltIn(input.builtIn),
      name,
      chips,
      layout,
    });
  }
  const row = await repository.insert(
    { userId, listId, builtIn: null, basedOn, name, hidden: false, chips, layout },
    MAX_LIST_VIEWS,
  );
  if (!row) throw tooManyViews();
  logger.info({ userId, listId, viewId: row.id, action: "create" }, "List view saved");
  return present(row);
}

interface ViewValues {
  userId: string;
  listId: string;
  name: string;
  chips: unknown[];
  layout?: ListViewLayout;
}

async function updateExistingView(
  repository: ListViewRepository,
  logger: Logger,
  target: ViewValues & { id: string },
): Promise<ListView> {
  const { userId, listId, id, name, chips, layout } = target;
  const existing = await repository.findMetaById(userId, listId, id);
  if (!existing) throw notFound();
  const previous = logger.isLevelEnabled("debug")
    ? ((await repository.findById(userId, listId, id)) ?? existing)
    : existing;
  const row = await repository.update(userId, listId, existing.id, {
    name,
    chips,
    layout,
    hidden: false,
  });
  if (!row) throw notFound();
  logSaved(logger, userId, listId, previous, row);
  return present(row);
}

async function saveBuiltInView(
  repository: ListViewRepository,
  logger: Logger,
  view: ViewValues & { builtIn: string },
): Promise<ListView> {
  const { userId, listId, builtIn } = view;
  const existing = await repository.findMetaByBuiltIn(userId, listId, builtIn);
  const previous = logger.isLevelEnabled("debug")
    ? await repository.findByBuiltIn(userId, listId, builtIn)
    : existing;
  const row = await repository.upsertBuiltIn(view, MAX_LIST_VIEWS);
  if (!row) throw tooManyViews();
  if (previous) logSaved(logger, userId, listId, previous, row);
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
    throw invalidInput([
      { field: "id", code: "invalid", message: "Choose exactly one of id or builtIn." },
    ]);
  }
  if (input.id == null && input.builtIn == null) {
    throw invalidInput([
      { field: "id", code: "required", message: "Choose exactly one of id or builtIn." },
    ]);
  }
  if (input.id != null) {
    const id = uuidOf(input.id);
    const existing = await repository.findMetaById(userId, listId, id);
    if (!existing) throw notFound();
    if (existing.hidden && existing.builtIn !== null) {
      throw invalidInput([{ field: "id", code: "invalid" }]);
    }
    const removed = await repository.deleteById(userId, listId, id);
    if (!removed) {
      const current = await repository.findMetaById(userId, listId, id);
      if (current?.hidden && current.builtIn !== null) {
        throw invalidInput([{ field: "id", code: "invalid" }]);
      }
      throw notFound();
    }
    logger.info({ userId, listId, viewId: removed.id, action: "delete" }, "List view deleted");
    return { deletedViewId: removed.id, listView: null };
  }
  const row = await repository.hideBuiltIn(
    userId,
    listId,
    parseBuiltIn(input.builtIn!),
    MAX_LIST_VIEWS,
  );
  if (!row) throw tooManyViews();
  logger.info(
    { userId, listId, viewId: row.id, builtIn: row.builtIn, action: "hide" },
    "List view hidden",
  );
  return { deletedViewId: null, listView: present(row) };
}

function present(row: StoredListView): ListView {
  return {
    id: row.id,
    listId: row.listId,
    builtIn: row.builtIn,
    basedOn: row.basedOn,
    name: row.name,
    hidden: row.hidden,
    position: row.position,
    chips: row.chips ?? null,
    layout: row.layout,
  };
}
