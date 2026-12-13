import { useCallback, useEffect, useRef, use } from "react";
import { ViewerProvider } from "@getbroccoli/web-sdk/people";
import type { DataTablePager, DataTableSort } from "@getbroccoli/web-sdk/ui";

import { applicationErrorOf } from "@/apollo";

import { listViewToSave, shouldRestoreListView } from "./savedListView";
import { listSearchChange, type ListAction, type ListSearch } from "./listSearch";

/** The Relay connection fields a list page reads. */
export interface Connection<Node> {
  edges: { node: Node }[];
  pageInfo: { hasNextPage: boolean; endCursor?: string | null };
}

export interface ListPageInput<SortKey extends string, Node> {
  search: ListSearch<SortKey>;
  /** Writes the patch into the route's search params; the route keeps its typed navigate. */
  writeSearch: (patch: Partial<ListSearch<SortKey>>, replace: boolean) => void;
  /** The connection of the current query; undefined while it loads. */
  current: Connection<Node> | undefined;
  /** The connection of the previous query, shown while the current one loads. */
  previous: Connection<Node> | undefined;
  error: unknown;
  /**
   * Makes the list open on the view its person left it in, kept in the browser. `defaults` are
   * the search values the route leaves out of the URL; keep them a constant.
   */
  saved?: { listId: string; defaults: Record<string, unknown> };
}

export interface ListPage<SortKey extends string, Node> {
  rows: Node[] | undefined;
  sort: DataTableSort<SortKey>;
  changeQuery: (q: string | undefined) => void;
  changeSort: (sort: DataTableSort<SortKey>) => void;
  pager: DataTablePager | undefined;
  /** The query's error, except an invalid cursor, which goes back to the first page. */
  error: unknown;
}

/** Search, sort and cursor paging of a list whose state lives in the URL. */
export function useListPage<SortKey extends string, Node>({
  search,
  writeSearch,
  current,
  previous,
  error,
  saved,
}: ListPageInput<SortKey, Node>): ListPage<SortKey, Node> {
  useSavedView(search, writeSearch, saved);
  const apply = useCallback(
    (action: ListAction<SortKey>) => {
      const { patch, replace } = listSearchChange(action);
      writeSearch(patch, replace);
    },
    [writeSearch],
  );
  const hasInvalidCursor =
    Boolean(search.after) &&
    Boolean(applicationErrorOf(error)?.fieldErrors.some(({ field }) => field === "after"));

  useEffect(() => {
    if (hasInvalidCursor) apply({ type: "resetCursor" });
  }, [hasInvalidCursor, apply]);

  const changeQuery = useCallback((q: string | undefined) => apply({ type: "query", q }), [apply]);
  const changeSort = useCallback(
    (sort: DataTableSort<SortKey>) => apply({ type: "sort", sort }),
    [apply],
  );

  // An empty old page cannot say whether the requested page is empty.
  const shown = current ?? (previous?.edges.length ? previous : undefined);
  // Only the current result continues the current search and sort.
  const endCursor = current?.pageInfo.endCursor;

  return {
    rows: shown?.edges.map(({ node }) => node),
    sort: { key: search.sort, direction: search.dir },
    changeQuery,
    changeSort,
    pager: shown && {
      hasNextPage: shown.pageInfo.hasNextPage,
      isFirstPage: !search.after,
      onNext: endCursor ? () => apply({ type: "next", after: endCursor }) : undefined,
      onFirst: () => apply({ type: "first" }),
    },
    error: hasInvalidCursor ? undefined : error,
  };
}

/** Restores a list's saved view on entry and saves each change after it. */
function useSavedView<SortKey extends string>(
  search: ListSearch<SortKey>,
  writeSearch: ListPageInput<SortKey, unknown>["writeSearch"],
  saved: ListPageInput<SortKey, unknown>["saved"],
) {
  const userId = use(ViewerProvider)?.id;
  const listId = saved?.listId;
  const defaults = saved?.defaults;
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
      if (view) return writeSearch(view, true);
    }
    restoring.current = false;
    writeView(key, listViewToSave({ ...search }, defaults));
  }, [key, defaults, search, searchText, writeSearch]);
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
