import { type ApolloCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { tabSlugOf } from "@getbroccoli/web-sdk/pages";
import type { FilterField } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";
import { toast } from "sonner";

import {
  DeleteListViewDocument,
  type DeleteListViewMutation,
  type DeleteListViewMutationVariables,
  type ListViewDeleteInput,
  RestoreBuiltInListViewsDocument,
  type RestoreBuiltInListViewsMutation,
  type RestoreBuiltInListViewsMutationVariables,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { removeDeletedListView, removeRestoredListViews } from "../cache";
import { browserStorage, clearedListSearch, listViewTargetInput } from "./listViewBrowser";
import { removeListViewBrowserState, removeListViewBrowserStates } from "./listViewLayout";
import type { ListSearch } from "./listQueryOf";
import {
  canDeleteListView,
  type DeclaredListView,
  type ListViewRow,
  type ResolvedListView,
  resolveListViewTabs,
  savedListViewSlug,
} from "./personalListViews";

type DeleteViewRun = ReturnType<
  typeof usePayloadMutation<DeleteListViewMutation, DeleteListViewMutationVariables>
>[0];
type RestoreViewsRun = ReturnType<
  typeof usePayloadMutation<
    RestoreBuiltInListViewsMutation,
    RestoreBuiltInListViewsMutationVariables
  >
>[0];

type Input = {
  userId: string | undefined;
  listId: string;
  cache: ApolloCache;
  declared: readonly DeclaredListView[];
  rows: readonly ListViewRow[];
  chipFields: readonly FilterField[];
  filterBar: boolean;
  openSlug: string | null;
  openTab: ResolvedListView | undefined;
  tabs: readonly ResolvedListView[];
  navigate: (patch: ListSearch) => void;
};

/** Deleting or hiding the open view, and restoring the module's built-in views. */
export function useListViewActions({
  userId,
  listId,
  cache,
  declared,
  rows,
  chipFields,
  filterBar,
  openSlug,
  openTab,
  tabs,
  navigate,
}: Input) {
  const [deleteView] = usePayloadMutation(DeleteListViewDocument);
  const [restoreViews] = usePayloadMutation(RestoreBuiltInListViewsDocument);
  const [deleteTarget, setDeleteTarget] = useState<ResolvedListView | null>(null);
  const askDelete = () => {
    if (openTab && canDeleteListView(tabs)) setDeleteTarget(openTab);
  };
  const confirmDelete = async () => {
    const target = deleteTarget;
    if (!target) return;
    setDeleteTarget(null);
    await performDelete({ target, userId, listId, cache, tabs, openSlug, navigate, deleteView });
  };
  const restore = async () => {
    await performRestore({
      userId,
      listId,
      cache,
      declared,
      rows,
      chipFields,
      filterBar,
      openSlug,
      navigate,
      restoreViews,
    });
  };
  return {
    deleteTarget,
    askDelete,
    cancelDelete: () => setDeleteTarget(null),
    confirmDelete,
    restore,
  };
}

async function performDelete({
  target,
  userId,
  listId,
  cache,
  tabs,
  openSlug,
  navigate,
  deleteView,
}: {
  target: ResolvedListView;
  userId: string | undefined;
  listId: string;
  cache: ApolloCache;
  tabs: readonly ResolvedListView[];
  openSlug: string | null;
  navigate: (patch: ListSearch) => void;
  deleteView: DeleteViewRun;
}): Promise<void> {
  try {
    const result = await deleteView({
      variables: {
        input: {
          listId,
          ...listViewTargetInput(target.target),
        } satisfies ListViewDeleteInput,
      },
    });
    removeDeletedListView(cache, listId, result.deletedListViewId, result.listView);
    if (userId) removeListViewBrowserState(browserStorage(), userId, listId, target.slug);
    if (target.slug === openSlug) {
      const next = tabs.find(({ slug }) => slug !== target.slug);
      navigate({ view: next?.slug, ...clearedListSearch() });
    }
  } catch {
    toast.error(t("processes.list.deleteFailed"));
  }
}

async function performRestore({
  userId,
  listId,
  cache,
  declared,
  rows,
  chipFields,
  filterBar,
  openSlug,
  navigate,
  restoreViews,
}: Omit<Input, "openTab" | "tabs"> & { restoreViews: RestoreViewsRun }): Promise<void> {
  const rowsToRemove = rows.filter(({ builtIn }) => builtIn !== null);
  const browserSlugs = [
    ...new Set([
      ...declared.map(({ name }) => tabSlugOf(name)),
      ...rowsToRemove.flatMap(({ id, builtIn }) => [builtIn!, savedListViewSlug(id)]),
    ]),
  ];
  try {
    const result = await restoreViews({ variables: { listId } });
    removeRestoredListViews(cache, listId, result.deletedListViewIds);
    if (userId) removeListViewBrowserStates(browserStorage(), userId, listId, browserSlugs);
    const remaining = resolveListViewTabs(
      declared,
      rows.filter(({ builtIn, hidden }) => builtIn === null && !hidden),
      chipFields,
      filterBar,
    );
    const nextSlug =
      openSlug && remaining.some(({ slug }) => slug === openSlug) ? openSlug : remaining[0]?.slug;
    navigate({ view: nextSlug, ...clearedListSearch() });
  } catch {
    toast.error(t("processes.list.restoreFailed"));
  }
}
