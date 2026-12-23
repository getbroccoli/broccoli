import type { ListSearch } from "./listQueryOf";
import {
  browserStorage,
  clearedListSearch,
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
  /** The open view's saved layout and unsaved changes, without what the address adds. */
  draftSearch: ListSearch;
  /** Whether all a saved view holds is read, so its filters can change without losing one. */
  ready: boolean;
  viewsPending: boolean;
  viewsFailed: boolean;
  browser: {
    writeUnsaved: (unsaved: UnsavedListView) => void;
    writeFolded: (folded: string[]) => void;
    clearFolded: () => void;
  };
  navigate: (patch: ListSearch) => unknown;
};

/** Changes of the open view, which it saves, and address changes, which only show. */
export function useListViewNavigation(input: Input) {
  const { enabled, userId, listId, openSlug, search, navigate, viewsPending, viewsFailed } = input;
  return {
    /** Changes the open view as the person asked. */
    changeSearch: (patch: ListSearch) => changeListViewSearch(patch, input),
    /** Shows the list differently for now; the open view stays as it is. */
    showSearch: (patch: ListSearch) => void navigate(pinnedViewSearch(search, openSlug, patch)),
    changeView: (slug: string) => {
      if (userId && listViewMemoryAllowed(enabled, userId, viewsPending, viewsFailed)) {
        setLastSelectedListView(browserStorage(), userId, listId, slug);
      }
      void navigate({ view: slug, ...clearedListSearch() });
    },
  };
}

function changeListViewSearch(patch: ListSearch, input: Input): void {
  const { enabled, userId, openSlug, search, draftSearch, browser, navigate } = input;
  if (!enabled || !userId || !openSlug || "view" in patch) {
    void navigate(patch);
    return;
  }
  const settings = VIEW_SETTINGS.filter((key) => key in patch);
  // Until the saved view is read, a change would be made to something else and then replace it.
  const unread = "chips" in patch ? !input.ready : input.viewsPending || input.viewsFailed;
  if (settings.length > 0 && unread) return;
  if (settings.length > 0) browser.writeUnsaved(changedListView(draftSearch, patch));
  if ("group" in patch) browser.clearFolded();
  else if ("folded" in patch) browser.writeFolded([...(patch.folded ?? [])]);
  // The view holds these now; a link's own values would hide them.
  const held = Object.fromEntries(settings.map((key) => [key, undefined]));
  void navigate(pinnedViewSearch(search, openSlug, { ...patch, ...held }));
}

const VIEW_SETTINGS = ["chips", "sort", "columns", "group"] as const;
