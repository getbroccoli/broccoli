import { type ApolloCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { tabSlugOf } from "@getbroccoli/web-sdk/pages";
import type { FilterField } from "@getbroccoli/web-sdk/ui";
import { useEffect, useRef, useState } from "react";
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
  type ListViewTarget,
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
  pauseAutosave: (target: ListViewTarget) => () => void;
  refetchViews: () => void;
};

/** Deleting or hiding the open view, and restoring the module's built-in views. */
export function useListViewActions(input: Input) {
  const { openTab, tabs } = input;
  const [deleteView] = usePayloadMutation(DeleteListViewDocument);
  const [restoreViews] = usePayloadMutation(RestoreBuiltInListViewsDocument);
  const [deleteTarget, setDeleteTarget] = useState<ResolvedListView | null>(null);
  const openSlugRef = useRef(input.openSlug);
  useEffect(() => {
    openSlugRef.current = input.openSlug;
  });
  const readOpenSlug = () => openSlugRef.current;
  const confirmDelete = async () => {
    const target = deleteTarget;
    if (!target) return;
    setDeleteTarget(null);
    await performDelete({ ...input, target, deleteView, readOpenSlug });
  };
  return {
    deleteTarget,
    askDelete: () => {
      if (openTab && canDeleteListView(tabs)) setDeleteTarget(openTab);
    },
    cancelDelete: () => setDeleteTarget(null),
    confirmDelete,
    restore: () => performRestore({ ...input, restoreViews, readOpenSlug }),
  };
}

async function performDelete(
  input: Input & {
    target: ResolvedListView;
    deleteView: DeleteViewRun;
    readOpenSlug: () => string | null;
  },
): Promise<void> {
  const {
    target,
    userId,
    listId,
    cache,
    tabs,
    navigate,
    deleteView,
    beforeWrite,
    pauseAutosave,
    readOpenSlug,
  } = input;
  const releasePause = pauseAutosave(target.target);
  try {
    await beforeWrite();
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
    if (readOpenSlug() === target.slug) {
      const next = tabs.find(({ slug }) => slug !== target.slug);
      navigate({ view: next?.slug, ...clearedListSearch() });
    }
  } catch {
    toast.error(t("processes.list.deleteFailed"));
  } finally {
    releasePause();
  }
}

async function performRestore(
  input: Input & { restoreViews: RestoreViewsRun; readOpenSlug: () => string | null },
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
    tabs,
    navigate,
    restoreViews,
    browser,
    beforeWrite,
    pauseAutosave,
    refetchViews,
    readOpenSlug,
  } = input;
  const browserSlugs = affectedBrowserSlugs(declared, rows);
  const activeTab = tabs.find(({ slug }) => slug === openSlug);
  const affectsActive = Boolean(activeTab && browserSlugs.includes(activeTab.slug));
  const releasePause = affectsActive && activeTab ? pauseAutosave(activeTab.target) : undefined;
  try {
    if (affectsActive) await beforeWrite();
    const result = await restoreViews({ variables: { listId } });
    if (!removeRestoredListViews(cache, listId, result.deletedListViewIds ?? [])) refetchViews();
    if (userId) removeListViewBrowserStates(browserStorage(), userId, listId, browserSlugs);
    const current = readOpenSlug();
    if (!current || !browserSlugs.includes(current)) return;
    browser.reset();
    const remaining = resolveListViewTabs(
      declared,
      rows.filter(({ builtIn, hidden }) => builtIn === null && !hidden),
      chipFields,
      filterBar,
    );
    const nextSlug = remaining.some(({ slug }) => slug === current) ? current : remaining[0]?.slug;
    navigate({ view: nextSlug, ...clearedListSearch() });
  } catch {
    toast.error(t("processes.list.restoreFailed"));
  } finally {
    releasePause?.();
  }
}

function affectedBrowserSlugs(
  declared: readonly DeclaredListView[],
  rows: readonly ListViewRow[],
): string[] {
  return [
    ...new Set([
      ...declared.map(({ name }) => tabSlugOf(name)),
      ...rows
        .filter(({ builtIn }) => builtIn !== null)
        .flatMap(({ id, builtIn }) => [builtIn!, savedListViewSlug(id)]),
    ]),
  ];
}
