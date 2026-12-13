import { useLocation } from "@tanstack/react-router";

import { useSavedView } from "@/lib/listPage";

import type { ListSearch } from "./listQueryOf";

const NO_DEFAULTS = {};
/** A viewer who removed every chip chose to show the rows without them. */
const KEEP_EMPTY = ["chips"];

/** Opens a page's record list on the view, chips, sort and columns its person left it in. */
export function useSavedRecordListView(
  search: ListSearch,
  recordType: string,
  changeSearch: (patch: ListSearch) => void,
) {
  const pathname = useLocation({ select: ({ pathname: path }) => path });
  const { view, sort, filter, columns, chips } = search;
  useSavedView({ view, sort, filter, columns, chips }, changeSearch, {
    listId: `page:${pathname}:${recordType}`,
    defaults: NO_DEFAULTS,
    keepEmpty: KEEP_EMPTY,
  });
}
