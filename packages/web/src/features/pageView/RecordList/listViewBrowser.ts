import type { ListSearch } from "./listQueryOf";
import {
  type ListViewStorage,
  listViewFoldedKey,
  listViewLayoutKey,
  parseListViewFolded,
  parseUnsavedListView,
  type UnsavedListView,
} from "./listViewLayout";
import type { ListViewTarget, ResolvedListView } from "./personalListViews";

/** Storage that treats refused browser storage as absent. */
export function browserStorage(): ListViewStorage {
  return {
    getItem: (key) => {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    setItem: (key, value) => {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // Storage may be full or refused; the view then lasts until the page closes.
      }
    },
    removeItem: (key) => {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Storage may be refused; nothing else to clear.
      }
    },
  };
}

/** Reads one view's unsaved changes and folded groups. */
export function readListViewBrowser(
  userId: string | undefined,
  listId: string,
  slug: string | null,
): { unsaved?: UnsavedListView; folded?: string[] } {
  if (!userId || !slug) return {};
  const storage = browserStorage();
  return {
    unsaved: parseUnsavedListView(storage.getItem(listViewLayoutKey(userId, listId, slug))),
    folded: parseListViewFolded(storage.getItem(listViewFoldedKey(userId, listId, slug))),
  };
}

/** The GraphQL selector matching a save or delete target. */
export function listViewTargetInput(target: ListViewTarget): { id: string } | { builtIn: string } {
  return "id" in target ? { id: target.id } : { builtIn: target.builtIn };
}

/** Address overrides cleared when a view opens. */
export function clearedListSearch() {
  return {
    sort: undefined,
    filter: undefined,
    columns: undefined,
    chips: undefined,
    group: undefined,
    folded: undefined,
  };
}

/** Address values a view saves, cleared once they are saved or taken back. */
export function clearedViewSettings() {
  return { sort: undefined, columns: undefined, chips: undefined, group: undefined };
}

/** The address patch that opens the first remaining tab after the open view is removed, or null. */
export function removedListViewSearch(
  openSlug: string | null,
  removedSlug: string,
  tabs: readonly ResolvedListView[],
): ListSearch | null {
  if (openSlug !== removedSlug) return null;
  return {
    view: tabs.find(({ slug }) => slug !== removedSlug)?.slug,
    ...clearedListSearch(),
  };
}

/** Whether the address sets any list override that wins over a remembered view. */
export function hasListViewAddressOverrides(search: ListSearch): boolean {
  return ADDRESS_OVERRIDE_KEYS.some((key) => search[key] !== undefined);
}

/** Whether list views are enabled, a user is signed in, and their query is neither pending nor failed. */
export function listViewMemoryAllowed(
  enabled: boolean,
  userId: string | undefined,
  pending: boolean,
  failed: boolean,
): boolean {
  return enabled && Boolean(userId) && !pending && !failed;
}

/**
 * Adds the open view to an address patch that would otherwise let its override win over a
 * remembered view. Explicit views and patches without an override stay as given.
 */
export function pinnedViewSearch(
  search: ListSearch,
  openSlug: string | null,
  patch: ListSearch,
): ListSearch {
  if (
    !openSlug ||
    typeof search.view === "string" ||
    typeof patch.view === "string" ||
    (!hasListViewAddressOverrides(search) && !hasListViewAddressOverrides(patch))
  ) {
    return patch;
  }
  return { ...patch, view: openSlug };
}

/** The open tab slug and the stale memory replacement a plain address may need. */
export function resolveOpenListViewSlug(
  search: ListSearch,
  tabs: readonly ResolvedListView[],
  remembered: string | undefined,
): { slug: string | null; fallback?: string | null } {
  const first = tabs[0]?.slug ?? null;
  if (typeof search.view === "string") {
    const asked = search.view;
    return {
      slug: tabs.some(({ slug }) => slug === asked) ? asked : first,
      fallback: undefined,
    };
  }
  if (hasListViewAddressOverrides(search)) return { slug: first, fallback: undefined };
  if (remembered !== undefined) {
    const restored = tabs.some(({ slug }) => slug === remembered) ? remembered : first;
    return {
      slug: restored,
      fallback: restored === remembered ? undefined : restored,
    };
  }
  return { slug: first, fallback: undefined };
}

/** Keeps the open view while it is still visible after tabs change order. */
export function stableOpenListViewSlug(
  resolvedSlug: string | null,
  tabs: readonly ResolvedListView[],
  previousSlug: string | null | undefined,
  explicitTarget = false,
): string | null {
  if (!explicitTarget && previousSlug && tabs.some(({ slug }) => slug === previousSlug)) {
    return previousSlug;
  }
  return resolvedSlug;
}

const ADDRESS_OVERRIDE_KEYS = ["chips", "filter", "sort", "columns", "group", "folded"] as const;
