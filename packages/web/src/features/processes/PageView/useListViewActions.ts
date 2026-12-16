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
  browser: { reset: () => void };
  beforeWrite: (flushPending?: boolean) => Promise<void>;
  refetchViews: () => void;
};

/** Deleting or hiding the open view, and restoring the module's built-in views. */
export function useListViewActions(input: Input) {
  const { openTab, tabs } = input;
  const [deleteView] = usePayloadMutation(DeleteListViewDocument);
  const [restoreViews] = usePayloadMutation(RestoreBuiltInListViewsDocument);
  const [deleteTarget, setDeleteTarget] = useState<ResolvedListView | null>(null);
  const confirmDelete = async () => {
    const target = deleteTarget;
    if (!target) return;
    setDeleteTarget(null);
    await performDelete({ ...input, target, deleteView });
  };
  return {
    deleteTarget,
    askDelete: () => {
      if (openTab && canDeleteListView(tabs)) setDeleteTarget(openTab);
    },
    cancelDelete: () => setDeleteTarget(null),
    confirmDelete,
    restore: () => performRestore({ ...input, restoreViews }),
  };
}

async function performDelete(
  input: Input & { target: ResolvedListView; deleteView: DeleteViewRun },
): Promise<void> {
  const { target, userId, listId, cache, tabs, openSlug, navigate, deleteView, beforeWrite } =
    input;
  await beforeWrite();
  try {
    const result = await deleteView({
      variables: {
        input: {
          listId,
          ...listViewTargetInput(target.target),
        } satisfies ListViewDeleteInput,
      },
    });
    if (!removeDeletedListView(cache, listId, result.deletedListViewId, result.listView)) {
      input.refetchViews();
    }
    if (userId) removeListViewBrowserState(browserStorage(), userId, listId, target.slug);
    if (target.slug === openSlug) {
      const next = tabs.find(({ slug }) => slug !== target.slug);
      navigate({ view: next?.slug, ...clearedListSearch() });
    }
  } catch {
    toast.error(t("processes.list.deleteFailed"));
  }
}

async function performRestore(input: Input & { restoreViews: RestoreViewsRun }): Promise<void> {
  const {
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
    browser,
    beforeWrite,
    refetchViews,
  } = input;
  await beforeWrite();
  const rowsToRemove = rows.filter(({ builtIn }) => builtIn !== null);
  const browserSlugs = [
    ...new Set([
      ...declared.map(({ name }) => tabSlugOf(name)),
      ...rowsToRemove.flatMap(({ id, builtIn }) => [builtIn!, savedListViewSlug(id)]),
    ]),
  ];
  try {
    const result = await restoreViews({ variables: { listId } });
    if (!removeRestoredListViews(cache, listId, result.deletedListViewIds)) refetchViews();
    if (userId) removeListViewBrowserStates(browserStorage(), userId, listId, browserSlugs);
    if (openSlug && browserSlugs.includes(openSlug)) browser.reset();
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
