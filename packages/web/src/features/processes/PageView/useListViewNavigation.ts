import type { ListSearch } from "./listQueryOf";
import {
  browserStorage,
  clearedListSearch,
  listViewMemoryAllowed,
  pinnedViewSearch,
} from "./listViewBrowser";
import {
  clearListViewLayout,
  type ListViewLayout,
  setLastSelectedListView,
} from "./listViewLayout";

type Browser = {
  layout?: ListViewLayout;
  folded?: string[];
  writeLayout: (layout: ListViewLayout) => void;
  writeFolded: (folded: string[]) => void;
  clearFolded: () => void;
  clear: () => void;
};

type Input = {
  enabled: boolean;
  userId: string | undefined;
  listId: string;
  openSlug: string | null;
  search: ListSearch;
  viewsPending: boolean;
  viewsFailed: boolean;
  browser: Browser;
  navigate: (patch: ListSearch) => unknown;
  cancelPendingSaves: () => Promise<void>;
};

/** Address writes that also keep the open view's browser layout and folded groups in step. */
export function useListViewNavigation({
  enabled,
  userId,
  listId,
  openSlug,
  search,
  viewsPending,
  viewsFailed,
  browser,
  navigate,
  cancelPendingSaves,
}: Input) {
  const write = (patch: ListSearch) =>
    changeListViewSearch(patch, {
      enabled,
      userId,
      openSlug,
      search,
      browser,
      navigate,
    });
  return {
    changeSearch: write,
    changeView: (slug: string) => {
      if (userId && listViewMemoryAllowed(enabled, userId, viewsPending, viewsFailed)) {
        setLastSelectedListView(browserStorage(), userId, listId, slug);
      }
      void navigate({ view: slug, ...clearedListSearch() });
    },
    resetView: async () => {
      await cancelPendingSaves();
      if (enabled && userId && openSlug) {
        clearListViewLayout(browserStorage(), userId, listId, openSlug);
        browser.clear();
      }
      await navigate(pinnedViewSearch(search, openSlug, clearedListSearch()));
    },
  };
}

function changeListViewSearch(
  patch: ListSearch,
  {
    enabled,
    userId,
    openSlug,
    search,
    browser,
    navigate,
  }: Omit<Input, "cancelPendingSaves" | "listId" | "viewsPending" | "viewsFailed">,
): void {
  if (!enabled || !userId || !openSlug || "view" in patch) {
    void navigate(patch);
    return;
  }
  const hasLayout = "sort" in patch || "columns" in patch || "group" in patch || "folded" in patch;
  if (hasLayout) {
    if ("sort" in patch || "columns" in patch || "group" in patch) {
      const next: ListViewLayout = {
        sort: browser.layout?.sort ?? null,
        columns: browser.layout?.columns ? [...browser.layout.columns] : null,
        group: browser.layout?.group ?? null,
      };
      if ("sort" in patch) next.sort = typeof patch.sort === "string" ? patch.sort : null;
      if ("columns" in patch) {
        next.columns = Array.isArray(patch.columns) ? [...patch.columns] : null;
      }
      if ("group" in patch) next.group = typeof patch.group === "string" ? patch.group : null;
      browser.writeLayout(next);
    }
    if ("group" in patch) browser.clearFolded();
    else if ("folded" in patch) {
      browser.writeFolded(Array.isArray(patch.folded) ? [...patch.folded] : []);
    }
  }
  void navigate(pinnedViewSearch(search, openSlug, patch));
}
