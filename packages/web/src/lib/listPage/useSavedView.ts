import { use, useEffect, useRef } from "react";
import { ViewerProvider } from "@getbroccoli/web-sdk/people";

import { listViewToSave, shouldRestoreListView } from "./savedListView";

/** Which list keeps its view in the browser, and the search values the route leaves out of the URL. */
export interface SavedView {
  listId: string;
  /** Keep it a constant, so the view is not saved again on every render. */
  defaults: Record<string, unknown>;
  /** Search keys whose empty value is still a choice, such as a chip row the viewer emptied. */
  keepEmpty?: readonly string[];
}

/** Restores a list's saved view on entry and saves each change after it. */
export function useSavedView<Search extends object>(
  search: Search,
  writeSearch: (patch: Partial<Search>, replace: boolean) => void,
  saved: SavedView | undefined,
) {
  const userId = use(ViewerProvider)?.id;
  const listId = saved?.listId;
  const defaults = saved?.defaults;
  const keepEmpty = saved?.keepEmpty;
  const key = listId && userId ? `broccoli:list:${userId}:${listId}:view` : undefined;
  // Only a visit with no search params restores, so a shared link or Back keeps its own view.
  const restoring = useRef(shouldRestoreListView(window.location.search));
  const searchText = JSON.stringify(search);
  const firstSearch = useRef(searchText);
  const attempted = useRef(false);
  useEffect(() => {
    if (!key || !defaults) return;
    if (restoring.current && searchText === firstSearch.current) {
      // Saving waits until the restored view shows, so it doesn't erase what it restores.
      if (attempted.current) return;
      attempted.current = true;
      const view = readView(key);
      if (view) return writeSearch(view as Partial<Search>, true);
    }
    restoring.current = false;
    writeView(key, listViewToSave(Object.fromEntries(Object.entries(search)), defaults, keepEmpty));
  }, [key, defaults, keepEmpty, search, searchText, writeSearch]);
}

function readView(key: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

function writeView(key: string, view: Record<string, unknown> | undefined) {
  try {
    if (view) localStorage.setItem(key, JSON.stringify(view));
    else localStorage.removeItem(key);
  } catch {
    // Storage may be full or refused; the view then lasts until the page closes.
  }
}
