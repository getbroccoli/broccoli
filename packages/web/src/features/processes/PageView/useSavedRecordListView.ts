import { useLocation } from "@tanstack/react-router";

import { useSavedView } from "@/lib/listPage";

import type { ListSearch } from "./listQueryOf";

const NO_DEFAULTS = {};

/** Opens a page's record list on the view, sort, filters and columns its person left it in. */
export function useSavedRecordListView(
  search: ListSearch,
  recordType: string,
  changeSearch: (patch: ListSearch) => void,
) {
  const pathname = useLocation({ select: ({ pathname: path }) => path });
  const { view, sort, filter, columns } = search;
  useSavedView({ view, sort, filter, columns }, changeSearch, {
    listId: `page:${pathname}:${recordType}`,
    defaults: NO_DEFAULTS,
  });
}
