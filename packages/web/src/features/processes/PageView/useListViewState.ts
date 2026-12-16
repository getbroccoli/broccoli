import { useQuery } from "@apollo/client/react";
import { useCache } from "@getbroccoli/web-sdk/data";
import type { RecordListProps } from "@getbroccoli/web-sdk/pages";
import { ViewerProvider } from "@getbroccoli/web-sdk/people";
import type { FilterField } from "@getbroccoli/web-sdk/ui";
import { useContext, useMemo } from "react";

import { ListViewsDocument } from "@/__generated__/graphql";

import { type ListField } from "./listField";
import { listQueryOf, type ListSearch } from "./listQueryOf";
import { openListViewSlug } from "./listViewBrowser";
import { mergeListViewSearch } from "./listViewLayout";
import { type ListViewRow, resolveListViewTabs } from "./personalListViews";
import { useListViewBrowserState } from "./useListViewBrowserState";

type Input = {
  props: RecordListProps;
  fields: readonly ListField[];
  chipFields: readonly FilterField[];
  search: ListSearch;
  listId: string;
};

/** The list views query, resolved tabs, browser layout and list query of a record list. */
export function useListViewState({ props, fields, chipFields, search, listId }: Input) {
  const enabled = (props.views?.length ?? 0) > 0;
  const userId = useContext(ViewerProvider)?.id;
  const cache = useCache();
  const declared = useMemo(() => props.views ?? [], [props.views]);
  const filterBar = Boolean(props.filterBar);
  const { rows, loading, failed, refetch } = useListViewRows(enabled, listId);
  const tabs = useMemo(
    () => resolveListViewTabs(declared, rows, chipFields, filterBar),
    [declared, rows, chipFields, filterBar],
  );
  const openSlug = openListViewSlug(search, tabs);
  const openTab = tabs.find(({ slug }) => slug === openSlug);
  const identity = enabled && userId && openSlug ? `${userId}\u0000${listId}\u0000${openSlug}` : "";
  const browser = useListViewBrowserState(userId, listId, openSlug);
  const mergedSearch = enabled
    ? mergeListViewSearch(search, browser.layout, browser.folded)
    : search;
  const query = listQueryOf(
    mergedSearch,
    props,
    fields,
    chipFields,
    enabled ? { tabs } : undefined,
  );
  return {
    enabled,
    listId,
    userId,
    cache,
    declared,
    filterBar,
    rows,
    tabs,
    openSlug,
    openTab,
    identity,
    viewsPending: enabled && loading,
    viewsFailed: failed,
    refetchViews: refetch,
    browser,
    query,
  };
}

function useListViewRows(
  enabled: boolean,
  listId: string,
): { rows: ListViewRow[]; loading: boolean; failed: boolean; refetch: () => void } {
  const { data, loading, error, refetch } = useQuery(ListViewsDocument, {
    variables: { listId },
    skip: !enabled,
    fetchPolicy: "cache-first",
  });
  return {
    rows: data?.listViews ?? [],
    loading,
    failed: Boolean(error) && !data,
    refetch: () => void refetch(),
  };
}
