import type { FilterChip } from "@getbroccoli/web-sdk/ui";

/** A view's sort in address form, shown columns and group field; null follows the list's own. */
export type ListViewLayout = {
  sort: string | null;
  columns: string[] | null;
  group: string | null;
};

/** One view's changes not saved to the account yet; null chips are still the saved ones. */
export type UnsavedListView = ListViewLayout & { chips: FilterChip[] | null };

/** The browser storage operations the view layout helpers use. */
export type ListViewStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** The browser key for one view's unsaved filters, sort, columns and group. */
export function listViewLayoutKey(userId: string, listId: string, slug: string): string {
  return `broccoli:list:${userId}:${listId}:${slug}:layout`;
}

/** The browser key for one view's folded group ids. */
export function listViewFoldedKey(userId: string, listId: string, slug: string): string {
  return `broccoli:list:${userId}:${listId}:${slug}:folded`;
}

/** The column-widths id a table uses for one view. */
export function listViewWidthsId(listId: string, slug: string): string {
  return `${listId}:${slug}`;
}

/** The browser key for one view's column widths. */
export function listViewWidthsKey(userId: string, listId: string, slug: string): string {
  return `broccoli:table:${userId}:${listId}:${slug}:widths`;
}

/** The browser key for the list-wide widths a view without its own widths falls back to. */
export function listViewWidthsFallbackKey(userId: string, listId: string): string {
  return `broccoli:table:${userId}:${listId}:widths`;
}

/** The browser key for the last view a person selected in a list. */
export function listViewLastSelectedKey(userId: string, listId: string): string {
  return `broccoli:list:${userId}:${listId}:last-view`;
}

/** Reads the remembered view slug; only a nonempty JSON string counts. */
export function parseLastSelectedListView(raw: string | null): string | undefined {
  if (raw === null) return undefined;
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === "string" && value.length > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Reads the person's last selected view for a list; unreadable storage counts as no memory. */
export function readLastSelectedListView(
  storage: ListViewStorage,
  userId: string,
  listId: string,
): string | undefined {
  try {
    return parseLastSelectedListView(storage.getItem(listViewLastSelectedKey(userId, listId)));
  } catch {
    return undefined;
  }
}

/** Remembers a selected view, or clears the remembered view when slug is null; failures are ignored. */
export function setLastSelectedListView(
  storage: ListViewStorage,
  userId: string,
  listId: string,
  slug: string | null,
): void {
  const key = listViewLastSelectedKey(userId, listId);
  if (slug === null) remove(storage, key);
  else write(storage, key, JSON.stringify(slug));
}

/** Reads one view's unsaved changes; unreadable storage counts as none. */
export function parseUnsavedListView(raw: string | null): UnsavedListView | undefined {
  if (raw === null) return undefined;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
    const { chips, sort, columns, group } = value as Record<string, unknown>;
    return {
      // The list query checks every chip before it uses one.
      chips: Array.isArray(chips) ? (chips as FilterChip[]) : null,
      sort: typeof sort === "string" ? sort : null,
      columns: isStringArray(columns) ? columns : null,
      group: typeof group === "string" ? group : null,
    };
  } catch {
    return undefined;
  }
}

/** Reads one view's folded groups; unreadable storage counts as no folded override. */
export function parseListViewFolded(raw: string | null): string[] | undefined {
  if (raw === null) return undefined;
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return undefined;
    return value.filter((item): item is string => typeof item === "string");
  } catch {
    return undefined;
  }
}

/** Copies the open view's folded groups and widths to a new view's keys. */
export function copyListViewBrowserState(
  storage: ListViewStorage,
  userId: string,
  listId: string,
  fromSlug: string,
  toSlug: string,
  folded: readonly string[],
): void {
  write(storage, listViewFoldedKey(userId, listId, toSlug), JSON.stringify([...folded]));
  const own = storage.getItem(listViewWidthsKey(userId, listId, fromSlug));
  const fallback = storage.getItem(listViewWidthsFallbackKey(userId, listId));
  const widths = own !== null ? own : fallback;
  if (widths !== null) {
    write(storage, listViewWidthsKey(userId, listId, toSlug), widths);
  }
}

/** Drops one view's unsaved changes, leaving its folded groups and widths. */
export function removeUnsavedListView(
  storage: ListViewStorage,
  userId: string,
  listId: string,
  slug: string,
): void {
  remove(storage, listViewLayoutKey(userId, listId, slug));
}

/** Removes every browser key one view owns, leaving the list-wide widths fallback. */
export function removeListViewBrowserState(
  storage: ListViewStorage,
  userId: string,
  listId: string,
  slug: string,
): void {
  removeUnsavedListView(storage, userId, listId, slug);
  remove(storage, listViewFoldedKey(userId, listId, slug));
  remove(storage, listViewWidthsKey(userId, listId, slug));
}

/** Removes every browser key of several views. */
export function removeListViewBrowserStates(
  storage: ListViewStorage,
  userId: string,
  listId: string,
  slugs: readonly string[],
): void {
  for (const slug of slugs) removeListViewBrowserState(storage, userId, listId, slug);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function write(storage: ListViewStorage, key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {
    // Storage may be full or refused; the view then lasts until the page closes.
  }
}

function remove(storage: ListViewStorage, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    // Storage may be refused; nothing else to clear.
  }
}
