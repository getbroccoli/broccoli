import { type ApolloCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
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
import {
  browserStorage,
  clearedListSearch,
  clearedViewSettings,
  listViewMemoryAllowed,
  listViewTargetInput,
  pinnedViewSearch,
  removedListViewSearch,
} from "./listViewBrowser";
import {
  removeListViewBrowserState,
  removeListViewBrowserStates,
  setLastSelectedListView,
  type UnsavedListView,
} from "./listViewLayout";
import type { ListSearch } from "./listQueryOf";
import {
  builtInListViewSlugs,
  canDeleteListView,
  type DeclaredListView,
  type ListViewRow,
  type ResolvedListView,
  resolveListViewTabs,
} from "./personalListViews";
import type { ListViewQueue } from "./useListViewQueue";
import { dismissListViewSaveToasts } from "./useListViewSave";
import { useStillOpen } from "./useStillOpen";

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
  enabled: boolean;
  viewsPending: boolean;
  viewsFailed: boolean;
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
  search: ListSearch;
  navigate: (patch: ListSearch) => unknown;
  queue: ListViewQueue;
  browser: {
    unsaved?: UnsavedListView;
    reset: () => void;
    clearUnsaved: (held: UnsavedListView | undefined) => void;
    clearFolded: () => void;
  };
  refetchViews: () => void;
  rememberRestoredView: (slug: string | null) => void;
};

/** Deleting, hiding or resetting the open view, and restoring the module's built-in views. */
export function useListViewActions(input: Input) {
  const { openTab, tabs, queue } = input;
  const stillOpen = useStillOpen(input);
  // The saved-view cache helpers merge these responses, so Apollo must not normalize them.
  const [deleteView] = usePayloadMutation(DeleteListViewDocument, { fetchPolicy: "no-cache" });
  const [restoreViews] = usePayloadMutation(RestoreBuiltInListViewsDocument, {
    // Restore has no row payload to cache, so Apollo must not write one.
    fetchPolicy: "no-cache",
  });
  const [deleteTarget, setDeleteTarget] = useState<ResolvedListView | null>(null);
  const deleteListView = (target: ResolvedListView) =>
    void queue.run(() => performDelete({ ...input, target, deleteView, stillOpen }));
  return {
    deleteTarget,
    /** Hides an open built-in view, which can be restored; asks first before deleting an own one. */
    removeView: () => {
      if (!openTab || !canDeleteListView(tabs)) return;
      if (openTab.own) setDeleteTarget(openTab);
      else deleteListView(openTab);
    },
    cancelDelete: () => setDeleteTarget(null),
    confirmDelete: () => {
      if (deleteTarget) deleteListView(deleteTarget);
      setDeleteTarget(null);
    },
    /** Takes an open built-in view back to what its module declares, its name included. */
    resetView: (id: string) => queue.run(() => performReset({ ...input, id, deleteView })),
    restore: () => queue.run(() => performRestore({ ...input, restoreViews, stillOpen })),
  };
}

async function performDelete(
  input: Input & {
    target: ResolvedListView;
    deleteView: DeleteViewRun;
    stillOpen: () => Input | null;
  },
): Promise<void> {
  const { target, userId, listId, cache, tabs, openSlug, navigate, deleteView, stillOpen } = input;
  try {
    const result = await deleteView({
      variables: {
        input: {
          listId,
          ...listViewTargetInput(target.target),
        } satisfies ListViewDeleteInput,
      },
    });
    // The person may have opened another view by the time it answers.
    const isStillOpen = Boolean(stillOpen());
    if (!removeDeletedListView(cache, listId, result.deletedListViewId, result.listView)) {
      input.refetchViews();
    }
    if (userId) removeListViewBrowserState(browserStorage(), userId, listId, target.slug);
    dismissListViewSaveToasts();
    const nextSearch = isStillOpen && removedListViewSearch(openSlug, target.slug, tabs);
    if (nextSearch) {
      rememberSelectedListView(input, nextSearch.view);
      void navigate(nextSearch);
    }
  } catch {
    toast.error(t("processes.list.deleteFailed"));
  }
}

async function performReset(
  input: Input & { id: string; deleteView: DeleteViewRun },
): Promise<void> {
  const { id, listId, cache, openSlug, search, navigate, browser, deleteView } = input;
  // Before the request: the person may have opened another view by the time it answers.
  const shown = { ...clearedViewSettings(), folded: undefined };
  void navigate(pinnedViewSearch(search, openSlug, shown));
  try {
    // Deleting the person's own row by its id, not the view by its slug, leaves the module's view.
    const result = await deleteView({ variables: { input: { listId, id } } });
    if (!removeDeletedListView(cache, listId, result.deletedListViewId, result.listView)) {
      input.refetchViews();
    }
    browser.clearUnsaved(browser.unsaved);
    browser.clearFolded();
    dismissListViewSaveToasts();
  } catch {
    toast.error(t("processes.list.resetViewFailed"));
  }
}

async function performRestore(
  input: Input & { restoreViews: RestoreViewsRun; stillOpen: () => Input | null },
): Promise<void> {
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
    refetchViews,
    stillOpen,
  } = input;
  const browserSlugs = builtInListViewSlugs(declared, rows);
  try {
    const result = await restoreViews({ variables: { listId } });
    // The person may have opened another view by the time it answers.
    const isStillOpen = Boolean(stillOpen());
    if (!removeRestoredListViews(cache, listId, result.deletedListViewIds ?? [])) refetchViews();
    if (userId) removeListViewBrowserStates(browserStorage(), userId, listId, browserSlugs);
    dismissListViewSaveToasts();
    if (!isStillOpen) return;
    const remaining = resolveListViewTabs(
      declared,
      rows.filter(({ builtIn, hidden }) => builtIn === null && !hidden),
      chipFields,
      filterBar,
    );
    const nextSlug =
      openSlug && remaining.some(({ slug }) => slug === openSlug) ? openSlug : remaining[0]?.slug;
    if (openSlug && browserSlugs.includes(openSlug)) {
      browser.reset();
      void navigate({ view: nextSlug, ...clearedListSearch() });
    }
    if (rememberSelectedListView(input, nextSlug)) {
      input.rememberRestoredView(nextSlug ?? null);
    }
  } catch {
    toast.error(t("processes.list.restoreFailed"));
  }
}

function rememberSelectedListView(
  input: Pick<Input, "enabled" | "userId" | "listId" | "viewsPending" | "viewsFailed">,
  slug: string | null | undefined,
): boolean {
  const { enabled, userId, listId, viewsPending, viewsFailed } = input;
  if (!userId || !listViewMemoryAllowed(enabled, userId, viewsPending, viewsFailed)) return false;
  setLastSelectedListView(browserStorage(), userId, listId, slug ?? null);
  return true;
}
