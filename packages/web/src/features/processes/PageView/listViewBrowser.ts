import type { ListSearch } from "./listQueryOf";
import {
  copyListViewBrowserState,
  type ListViewLayout,
  type ListViewStorage,
  listViewFoldedKey,
  listViewLayoutKey,
  parseListViewFolded,
  parseListViewLayout,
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

/** Reads one view's browser layout and folded groups. */
export function readListViewBrowser(
  userId: string | undefined,
  listId: string,
  slug: string | null,
): { layout?: ListViewLayout; folded?: string[] } {
  if (!userId || !slug) return {};
  const storage = browserStorage();
  return {
    layout: parseListViewLayout(storage.getItem(listViewLayoutKey(userId, listId, slug))),
    folded: parseListViewFolded(storage.getItem(listViewFoldedKey(userId, listId, slug))),
  };
}

/** The GraphQL selector matching a save or delete target. */
export function listViewTargetInput(target: ListViewTarget): { id: string } | { builtIn: string } {
  return "id" in target ? { id: target.id } : { builtIn: target.builtIn };
}

/** Address overrides cleared when a view opens or resets. */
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

/** Copies the effective open view's layout, folded groups and widths to a new view's keys. */
export function copyCreatedListView(
  userId: string,
  listId: string,
  fromSlug: string,
  toSlug: string,
  query: {
    order?: { field: string; direction: "ASC" | "DESC" };
    columns: readonly string[];
    group?: { name: string };
    folded: readonly string[];
  },
): void {
  const layout: ListViewLayout = {
    sort: query.order
      ? query.order.direction === "DESC"
        ? `-${query.order.field}`
        : query.order.field
      : null,
    columns: [...query.columns],
    group: query.group?.name ?? null,
  };
  copyListViewBrowserState(
    browserStorage(),
    userId,
    listId,
    fromSlug,
    toSlug,
    layout,
    query.folded,
  );
}

const ADDRESS_OVERRIDE_KEYS = ["chips", "filter", "sort", "columns", "group", "folded"] as const;
