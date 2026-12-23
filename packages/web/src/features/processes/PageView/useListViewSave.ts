import { type ApolloCache, PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { type ListViewSaveInput, SaveListViewDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { putSavedListView } from "../cache";
import {
  browserStorage,
  clearedListSearch,
  listViewMemoryAllowed,
  listViewTargetInput,
} from "./listViewBrowser";
import {
  copyListViewBrowserState,
  listViewLayoutKey,
  removeUnsavedListView,
  setLastSelectedListView,
} from "./listViewLayout";
import type { ListSearch } from "./listQueryOf";
import { type ResolvedListView, savedListViewSlug } from "./personalListViews";
import {
  changedListView,
  copiedListViewName,
  sameListViewSettings,
  savedListViewSettings,
  type ShownListView,
  storedChipsOf,
} from "./unsavedListView";

export type ListViewSaveResult = { ok: true; id: string } | { ok: false; error: string };

type Input = {
  enabled: boolean;
  viewsPending: boolean;
  viewsFailed: boolean;
  userId: string | undefined;
  listId: string;
  cache: ApolloCache;
  filterBar: boolean;
  openTab: ResolvedListView | undefined;
  /** Names no new view may take. */
  takenNames: readonly string[];
  query: ShownListView & { folded: readonly string[] };
  /** The search the open view shows, its saved layout and unsaved changes included. */
  shownSearch: ListSearch;
  navigate: (patch: ListSearch) => unknown;
  showSaved: () => void;
  refetchViews: () => void;
};

/** Saving what the open view shows: into the view itself, or as a new one. */
export function useListViewSave(input: Input) {
  const [saving, setSaving] = useState(false);
  const save = useSaveListView(input);
  const latest = useRef<Input | null>(null);
  useEffect(() => {
    latest.current = input;
    return () => {
      latest.current = null;
    };
  });
  /** What the page shows now, if it still shows what was sent: a change made meanwhile stays unsaved. */
  const stillShown = () => {
    const now = latest.current;
    return now?.listId === input.listId &&
      now.openTab?.slug === input.openTab?.slug &&
      sameListViewSettings(now.query, input.query)
      ? now
      : null;
  };
  /** Runs one save at a time and says in a toast that it failed. */
  const saveOnce = async (run: () => Promise<ListViewSaveResult>) => {
    if (saving) return;
    setSaving(true);
    const result = await run();
    setSaving(false);
    if (!result.ok) toast.error(result.error, { id: "list-view-save-failed" });
  };
  const createView = async (name: string): Promise<ListViewSaveResult> => {
    const origin = input.openTab?.slug;
    const saved = await save({ listId: input.listId, name, ...savedListViewSettings(input) });
    if (saved.ok && origin && stillShown()) {
      openCreatedView(input, origin, savedListViewSlug(saved.id));
    }
    return saved;
  };
  const saveChanges = async (openTab: ResolvedListView): Promise<ListViewSaveResult> => {
    const target = { listId: input.listId, ...listViewTargetInput(openTab.target) };
    const settings = savedListViewSettings(input);
    const saved = await save({ ...target, name: openTab.name, ...settings });
    if (!saved.ok) return saved;
    const now = stillShown();
    if (now) now.showSaved();
    else forgetSavedChanges(input, openTab.slug);
    return saved;
  };
  return {
    saving,
    createView,
    renameView: (view: ResolvedListView, name: string) =>
      save({
        listId: input.listId,
        ...listViewTargetInput(view.target),
        name,
        // Renaming keeps the saved filters; the ones on screen may not be saved yet.
        chips: storedChipsOf(view),
      }),
    saveView: () => {
      const { openTab } = input;
      if (openTab?.own) void saveOnce(() => saveChanges(openTab));
    },
    duplicateView: () => {
      const { openTab, takenNames } = input;
      if (openTab) void saveOnce(() => createView(copiedListViewName(openTab.name, takenNames)));
    },
  };
}

function useSaveListView({ cache, listId, refetchViews }: Input) {
  // The saved-view cache helpers merge this response, so Apollo must not normalize it.
  const [runSave] = usePayloadMutation(SaveListViewDocument, { fetchPolicy: "no-cache" });
  return async (view: ListViewSaveInput): Promise<ListViewSaveResult> => {
    try {
      const { listView } = await runSave({ variables: { input: view } });
      if (!listView) return { ok: false, error: t("processes.list.saveViewFailed") };
      if (!putSavedListView(cache, listId, listView)) refetchViews();
      return { ok: true, id: listView.id };
    } catch (error) {
      const refusal =
        error instanceof PayloadFailure
          ? (error.payloadError as { message?: string }).message
          : undefined;
      return { ok: false, error: refusal ?? t("processes.list.saveViewFailed") };
    }
  };
}

/** Drops the unsaved changes of a view left while it saved, unless they changed since. */
function forgetSavedChanges({ userId, listId, shownSearch }: Input, slug: string): void {
  if (!userId) return;
  const storage = browserStorage();
  const sent = JSON.stringify(changedListView(shownSearch, {}));
  if (storage.getItem(listViewLayoutKey(userId, listId, slug)) === sent) {
    removeUnsavedListView(storage, userId, listId, slug);
  }
}

/** Opens a new view with the folded groups and widths of the one it came from. */
function openCreatedView(input: Input, origin: string, created: string): void {
  const { enabled, userId, listId, query, viewsPending, viewsFailed, navigate } = input;
  if (userId) {
    const storage = browserStorage();
    copyListViewBrowserState(storage, userId, listId, origin, created, query.folded);
    removeUnsavedListView(storage, userId, listId, origin);
    if (listViewMemoryAllowed(enabled, userId, viewsPending, viewsFailed)) {
      setLastSelectedListView(storage, userId, listId, created);
    }
  }
  void navigate({ view: created, ...clearedListSearch() });
}
