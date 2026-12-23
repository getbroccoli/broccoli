import type { ListSearch } from "./listQueryOf";
import {
  browserStorage,
  clearedListSearch,
  clearedViewSettings,
  listViewMemoryAllowed,
  pinnedViewSearch,
} from "./listViewBrowser";
import { setLastSelectedListView, type UnsavedListView } from "./listViewLayout";
import { changedListView } from "./unsavedListView";

type Input = {
  enabled: boolean;
  userId: string | undefined;
  listId: string;
  openSlug: string | null;
  search: ListSearch;
  /** The search the open view shows, its saved layout and unsaved changes included. */
  shownSearch: ListSearch;
  changed: boolean;
  viewsPending: boolean;
  viewsFailed: boolean;
  browser: {
    writeUnsaved: (unsaved: UnsavedListView) => void;
    clearUnsaved: () => void;
    writeFolded: (folded: string[]) => void;
    clearFolded: () => void;
  };
  navigate: (patch: ListSearch) => unknown;
};

/** Address writes that also keep the open view's unsaved changes and folded groups in step. */
export function useListViewNavigation(input: Input) {
  const { userId, listId, openSlug, search, browser, navigate } = input;
  /** Drops the open view's unsaved changes, so the list shows what is saved. */
  const showSaved = () => {
    browser.clearUnsaved();
    void navigate(pinnedViewSearch(search, openSlug, clearedViewSettings()));
  };
  return {
    changeSearch: (patch: ListSearch) => changeListViewSearch(patch, input),
    changeView: (slug: string) => {
      if (userId && remembersViews(input)) {
        setLastSelectedListView(browserStorage(), userId, listId, slug);
      }
      keepLinkChanges(input);
      void navigate({ view: slug, ...clearedListSearch() });
    },
    showSaved,
    /** Takes the open view back to what is saved, with every group open. */
    reset: () => {
      browser.clearUnsaved();
      browser.clearFolded();
      const cleared = { ...clearedViewSettings(), folded: undefined };
      void navigate(pinnedViewSearch(search, openSlug, cleared));
    },
  };
}

function remembersViews({ enabled, userId, viewsPending, viewsFailed }: Input): boolean {
  return listViewMemoryAllowed(enabled, userId, viewsPending, viewsFailed);
}

/** Keeps the changes a link brought: they are only in the address, which the next view clears. */
function keepLinkChanges(input: Input): void {
  if (input.changed && remembersViews(input)) {
    input.browser.writeUnsaved(changedListView(input.shownSearch, {}));
  }
}

function changeListViewSearch(patch: ListSearch, input: Input): void {
  const { enabled, userId, openSlug, search, shownSearch, browser, navigate } = input;
  if ("view" in patch) keepLinkChanges(input);
  if (!enabled || !userId || !openSlug || "view" in patch) {
    void navigate(patch);
    return;
  }
  if (VIEW_SETTINGS.some((key) => key in patch)) {
    browser.writeUnsaved(changedListView(shownSearch, patch));
  }
  if ("group" in patch) browser.clearFolded();
  else if ("folded" in patch) browser.writeFolded([...(patch.folded ?? [])]);
  void navigate(pinnedViewSearch(search, openSlug, patch));
}

const VIEW_SETTINGS = ["chips", "sort", "columns", "group"] as const;
