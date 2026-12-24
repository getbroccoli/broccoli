import { useEffect, useState } from "react";

import {
  browserStorage,
  hasListViewAddressOverrides,
  listViewMemoryAllowed,
  resolveOpenListViewSlug,
  stableOpenListViewSlug,
} from "./listViewBrowser";
import { readLastSelectedListView, setLastSelectedListView } from "./listViewLayout";
import type { ListSearch } from "./listQueryOf";
import type { ResolvedListView } from "./personalListViews";

type Input = {
  enabled: boolean;
  userId: string | undefined;
  listId: string;
  search: ListSearch;
  tabs: readonly ResolvedListView[];
  pending: boolean;
  failed: boolean;
};

/** Resolves the remembered view on a plain address once the views query settles. */
export function useListViewMemory({
  enabled,
  userId,
  listId,
  search,
  tabs,
  pending,
  failed,
}: Input): {
  openSlug: string | null;
  /** Keeps a restore's remembered view until the restored tabs render. */
  rememberRestoredView: (slug: string | null) => void;
} {
  const plainAddress = typeof search.view !== "string" && !hasListViewAddressOverrides(search);
  const allowed = listViewMemoryAllowed(enabled, userId, pending, failed);
  const remembered =
    allowed && userId && plainAddress
      ? readLastSelectedListView(browserStorage(), userId, listId)
      : undefined;
  const resolution = resolveOpenListViewSlug(search, tabs, remembered);
  const [pendingRestoreView, setPendingRestoreView] = useState<string | null>(null);
  if (tabs.length > 0 && pendingRestoreView !== null) setPendingRestoreView(null);
  const pendingRestore =
    tabs.length === 0 && remembered !== undefined && remembered === pendingRestoreView;
  const key = memoryKeyOf(enabled, userId, listId, search, remembered);
  const [previous, setPrevious] = useState<{ key: string; slug: string | null } | null>(null);
  let slug = resolution.slug;
  if (previous?.key === key) {
    slug = stableOpenListViewSlug(slug, tabs, previous.slug, typeof search.view === "string");
  }
  if (previous?.key !== key || previous.slug !== slug) {
    setPrevious({ key, slug });
  }
  useEffect(() => {
    if (!allowed || !userId || resolution.fallback === undefined || pendingRestore) return;
    setLastSelectedListView(browserStorage(), userId, listId, resolution.fallback);
  }, [allowed, userId, listId, resolution.fallback, pendingRestore]);
  return {
    openSlug: slug,
    rememberRestoredView: (nextSlug) => setPendingRestoreView(nextSlug),
  };
}

function memoryKeyOf(
  enabled: boolean,
  userId: string | undefined,
  listId: string,
  search: ListSearch,
  remembered: string | undefined,
): string {
  const address = JSON.stringify([
    search.view,
    search.q,
    search.sort,
    search.group,
    search.chips,
    search.filter,
    search.columns,
    search.folded,
  ]);
  return `${enabled}\u0000${userId ?? ""}\u0000${listId}\u0000${address}\u0000${remembered === undefined ? "" : `remembered:${remembered}`}`;
}
