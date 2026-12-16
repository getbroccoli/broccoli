import { useEffect } from "react";

import {
  browserStorage,
  hasListViewAddressOverrides,
  resolveOpenListViewSlug,
} from "./listViewBrowser";
import { readLastSelectedListView, rememberListViewFallback } from "./listViewLayout";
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
}: Input): string | null {
  const plainAddress = typeof search.view !== "string" && !hasListViewAddressOverrides(search);
  const allowed = enabled && Boolean(userId) && !pending && !failed;
  const remembered =
    allowed && userId && plainAddress
      ? readLastSelectedListView(browserStorage(), userId, listId)
      : undefined;
  const resolution = resolveOpenListViewSlug(search, tabs, remembered);
  useEffect(() => {
    if (!allowed || !userId || resolution.fallback === undefined) return;
    rememberListViewFallback(browserStorage(), userId, listId, resolution.fallback);
  }, [allowed, userId, listId, resolution.fallback]);
  return resolution.slug;
}
