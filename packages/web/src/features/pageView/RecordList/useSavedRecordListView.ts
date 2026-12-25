import { useLocation } from "@tanstack/react-router";
import { useContext } from "react";

import { useSavedView } from "@/lib/listPage";

import type { ListSearch } from "./listQueryOf";
import { type PageScope, PageScopeContext } from "../pageScope";

const NO_DEFAULTS = {};
/** A viewer who removed every chip chose to show the rows without them. */
const KEEP_EMPTY = ["chips"];

/** What a record list keeps in the browser: never `view`, and `q` only when the list owns word search. */
export function savedRecordListSearch(search: ListSearch, rememberQuery: boolean): ListSearch {
  const rest = { ...search };
  delete rest.view;
  if (!rememberQuery) delete rest.q;
  return rest;
}

/** A restored saved view without `q` for a list that does not own word search. */
export function restoredRecordListSearch(patch: ListSearch, rememberQuery: boolean): ListSearch {
  const rest = { ...patch };
  delete rest.view;
  if (!rememberQuery) delete rest.q;
  return rest;
}

/** Opens a page's record list on the view, chips, sort, columns and groups its person left it in. */
export function useSavedRecordListView(
  search: ListSearch,
  recordType: string,
  changeSearch: (patch: ListSearch) => void,
  enabled = true,
  rememberQuery = false,
) {
  const listId = useRecordListId(recordType);
  const writeSearch = (patch: ListSearch) =>
    changeSearch(restoredRecordListSearch(patch, rememberQuery));
  useSavedView(
    savedRecordListSearch(search, rememberQuery),
    writeSearch,
    enabled ? { listId, defaults: NO_DEFAULTS, keepEmpty: KEEP_EMPTY } : undefined,
  );
}

/** The saved view's id for a record list of this page, which its column widths are kept under too. */
export function useRecordListId(recordType: string): string {
  const scope = useContext(PageScopeContext);
  const pathname = useLocation({ select: ({ pathname: path }) => path });
  return savedViewListId(scope, pathname, recordType);
}

/**
 * The view's id: one per module page pattern, so every parent's page shares it; a list outside an
 * app page has one address, so its address is its id.
 */
export function savedViewListId(
  scope: PageScope | null,
  pathname: string,
  recordType: string,
): string {
  return scope
    ? `page:${scope.moduleId}:${scope.path}:${recordType}`
    : `page:${pathname}:${recordType}`;
}
