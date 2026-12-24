// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- Reconcile reads a fresh list snapshot without writing it into the cache.
import { useApolloClient, useQuery } from "@apollo/client/react";
import { type ApolloCache, useCache } from "@getbroccoli/web-sdk/data";
import type { RecordListProps } from "@getbroccoli/web-sdk/pages";
import { ViewerProvider } from "@getbroccoli/web-sdk/people";
import type { FilterField } from "@getbroccoli/web-sdk/ui";
import { useContext, useMemo } from "react";

import { ListViewsDocument } from "@/__generated__/graphql";

import { type ListField } from "../listField";
import { listQueryOf, type ListSearch } from "./listQueryOf";
import type { ListViewRow, ResolvedListView } from "./personalListViews";
import { viewSearchOf } from "./unsavedListView";
import { useListViewBrowserState } from "./useListViewBrowserState";
import { useListViewMemory } from "./useListViewMemory";
import { useListViewReorder } from "./useListViewReorder";

type Input = {
  props: RecordListProps;
  fields: readonly ListField[];
  chipFields: readonly FilterField[];
  /** Whether the labels a filter may name are read. */
  labelsRead: boolean;
  search: ListSearch;
  listId: string;
};

type SourceInput = {
  props: RecordListProps;
  userId: string | undefined;
  cache: ApolloCache;
  listId: string;
  chipFields: readonly FilterField[];
};

type QueryInput = {
  enabled: boolean;
  props: RecordListProps;
  fields: readonly ListField[];
  chipFields: readonly FilterField[];
  search: ListSearch;
  openTab: ResolvedListView | undefined;
  tabs: readonly ResolvedListView[];
  browser: ReturnType<typeof useListViewBrowserState>;
};

/** The list views query, resolved tabs, unsaved changes and list query of a record list. */
export function useListViewState(input: Input) {
  const { props, fields, chipFields, labelsRead, search, listId } = input;
  const userId = useContext(ViewerProvider)?.id;
  const cache = useCache();
  const source = useListViewSources({ props, userId, cache, listId, chipFields });
  const { openSlug, rememberRestoredView } = useListViewMemory({
    enabled: source.enabled,
    userId,
    listId,
    search,
    tabs: source.tabs,
    pending: source.viewsPending,
    failed: source.viewsFailed,
  });
  const openTab = source.tabs.find(({ slug }) => slug === openSlug);
  const browser = useListViewBrowserState(userId, listId, openSlug);
  const shown = listViewQueryFor({
    enabled: source.enabled,
    props,
    fields,
    chipFields,
    search,
    openTab,
    tabs: source.tabs,
    browser,
  });
  return {
    ...source,
    listId,
    userId,
    cache,
    /** Whether the saved views and the fields they name are read, so a save keeps all of a view. */
    ready:
      !source.viewsPending &&
      !source.viewsFailed &&
      fields.length > 0 &&
      // A declared label filter counts as hidden until its label is read.
      (labelsRead || !openTab?.hidden.length),
    openSlug,
    openTab,
    browser,
    ...shown,
    rememberRestoredView,
  };
}

function useListViewSources({ props, userId, cache, listId, chipFields }: SourceInput) {
  const enabled = (props.views?.length ?? 0) > 0;
  const declared = useMemo(() => props.views ?? [], [props.views]);
  const filterBar = Boolean(props.filterBar);
  const { rows, loading, failed, refetch, reconcile } = useListViewRows(enabled, listId);
  const reorder = useListViewReorder({
    enabled,
    userId,
    listId,
    cache,
    rows,
    declared,
    chipFields,
    filterBar,
    reconcileViews: reconcile,
  });
  return {
    enabled,
    declared,
    filterBar,
    rows,
    ...reorder,
    viewsPending: enabled && loading,
    viewsFailed: failed,
    refetchViews: refetch,
  };
}

/** The list query of what the open view shows, of the view without the address, and of what is saved. */
function listViewQueryFor({
  enabled,
  props,
  fields,
  chipFields,
  search,
  openTab,
  tabs,
  browser,
}: QueryInput) {
  if (!enabled) {
    const query = listQueryOf(search, props, fields, chipFields);
    return {
      query,
      shownSearch: search,
      draftSearch: search,
      draftQuery: query,
      savedQuery: query,
    };
  }
  const saved = openTab?.row?.layout ?? null;
  const view = openTab?.slug;
  const shownSearch = viewSearchOf({ ...search, view }, browser, saved);
  const queryOf = (shown: ListSearch) => listQueryOf(shown, props, fields, chipFields, { tabs });
  const draftSearch = viewSearchOf({ view }, browser, saved);
  return {
    query: queryOf(shownSearch),
    shownSearch,
    draftSearch,
    draftQuery: queryOf(draftSearch),
    savedQuery: queryOf(viewSearchOf({ view }, {}, saved)),
  };
}

function useListViewRows(
  enabled: boolean,
  listId: string,
): {
  rows: ListViewRow[];
  loading: boolean;
  failed: boolean;
  refetch: () => void;
  reconcile: () => Promise<readonly ListViewRow[] | null>;
} {
  const client = useApolloClient();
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
    reconcile: async () => {
      try {
        const result = await client.query({
          query: ListViewsDocument,
          variables: { listId },
          // The reconciled rows must come from the server, not an older cached list.
          fetchPolicy: "no-cache",
        });
        return result.data?.listViews ?? null;
      } catch {
        return null;
      }
    },
  };
}
