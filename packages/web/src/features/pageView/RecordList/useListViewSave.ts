import { type ApolloCache, PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { type ListViewSaveInput, SaveListViewDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { putSavedListView, savedListView } from "./cache";
import {
  browserStorage,
  clearedListSearch,
  listViewMemoryAllowed,
  listViewTargetInput,
  readListViewBrowser,
} from "./listViewBrowser";
import {
  copyListViewBrowserState,
  setLastSelectedListView,
  type UnsavedListView,
} from "./listViewLayout";
import type { ListSearch } from "./listQueryOf";
import { copiedViewOrigin, type ResolvedListView, savedListViewSlug } from "./personalListViews";
import {
  copiedListViewName,
  hasValue,
  listViewSettingsOf,
  sameListViewSettings,
  savedListViewSettings,
  type ShownListView,
  storedChipsOf,
} from "./unsavedListView";
import { useListViewAutosave } from "./useListViewAutosave";
import type { ListViewQueue } from "./useListViewQueue";
import { useStillOpen } from "./useStillOpen";

/** Why a view was not saved; `gone` when it was deleted elsewhere, so saving again can't work. */
type ListViewSaveRefusal = { ok: false; error: string; gone?: boolean };

export type ListViewSaveResult = { ok: true; id: string } | ListViewSaveRefusal;

type Input = {
  enabled: boolean;
  viewsPending: boolean;
  viewsFailed: boolean;
  ready: boolean;
  userId: string | undefined;
  listId: string;
  cache: ApolloCache;
  filterBar: boolean;
  openTab: ResolvedListView | undefined;
  /** Names no new view may take. */
  takenNames: readonly string[];
  query: ShownListView & { folded: readonly string[] };
  /** The search the open view shows, the address included. */
  shownSearch: ListSearch;
  /** The open view with its unsaved changes, without what the address adds. */
  draftSearch: ListSearch;
  draftQuery: ShownListView;
  /** What the open view shows when nothing is unsaved. */
  savedQuery: ShownListView;
  browser: {
    unsaved?: UnsavedListView;
    forgetUnsaved: (held: UnsavedListView | undefined) => void;
    clearUnsaved: (held: UnsavedListView | undefined) => void;
  };
  queue: ListViewQueue;
  navigate: (patch: ListSearch) => unknown;
  refetchViews: () => void;
  /** Takes a built-in view back to what its module declares, by the id of the person's own row. */
  resetView: (id: string) => Promise<void>;
};

/** Saving the open view: its changes by themselves, with an undo, and its name; and copying it. */
export function useListViewSave(input: Input) {
  const { cache, listId, openTab, takenNames, browser, queue } = input;
  const page: Page = { input, save: useSaveListView(input), stillOpen: useStillOpen(input) };
  const view = `${listId}\u0000${openTab?.slug ?? ""}`;
  const offerUndo = useUndoOffer(page, view);
  useListViewAutosave({
    view,
    ready: input.ready,
    busy: queue.busy,
    unsaved: browser.unsaved,
    save: () => void saveChanges(page, offerUndo),
  });
  return {
    createView: (name: string) => createView(page, name),
    renameView: (openView: ResolvedListView, name: string) => {
      // An undo offered before the rename would take the new name back too.
      toast.dismiss(UNDO_TOAST);
      return queue.run(() => {
        const row = savedListView(cache, listId, openView.target) ?? openView.row;
        return saveView(page, { ...openView, row }, name);
      });
    },
    duplicateView: async () => {
      if (!openTab) return;
      const created = await createView(page, copiedListViewName(openTab.name, takenNames));
      if (!created.ok) toast.error(created.error, { id: FAILED_TOAST });
    },
  };
}

/** One rendering of the open view, and what its saves need. */
type Page = {
  input: Input;
  save: ReturnType<typeof useSaveListView>;
  /** The page as it is now, if the view that was open still is. */
  stillOpen: () => Input | null;
};

/** Offers to undo the first save after a view opens, until another view does. */
function useUndoOffer(page: Page, view: string) {
  const offered = useRef(false);
  useEffect(
    () => () => {
      offered.current = false;
      dismissListViewSaveToasts();
    },
    [view],
  );
  return (savedId: string) => {
    if (!page.stillOpen() || offered.current) return;
    offered.current = true;
    const onClick = () => {
      offered.current = false;
      void undoChanges(page, savedId);
    };
    toast.success(t("processes.list.viewUpdated"), {
      id: UNDO_TOAST,
      action: { label: t("processes.list.undoViewUpdate"), onClick },
    });
  };
}

async function saveChanges(page: Page, offerUndo: (savedId: string) => void): Promise<void> {
  const { input, stillOpen } = page;
  const { cache, listId, openTab, browser, draftQuery, savedQuery, queue } = input;
  if (!openTab || !browser.unsaved) return;
  // A save on its way may be storing what this change takes back.
  if (!queue.busy && sameListViewSettings(draftQuery, savedQuery)) {
    forgetSaved(input, browser.unsaved);
    return;
  }
  // Asked in turn: a reset or delete before it may drop the changes, and a rename the name.
  const saved = await queue.run(async () => {
    if (!isUnsavedKept(input, stillOpen())) return null;
    const name = savedListView(cache, listId, openTab.target)?.name ?? openTab.name;
    return saveView(page, openTab, name);
  });
  if (!saved) return;
  if (!saved.ok) {
    if (saved.gone) return void toast.error(saved.error);
    const onClick = () => void saveChanges(page, offerUndo);
    const action = { label: t("processes.list.saveAgain"), onClick };
    // Nothing else says the change is not saved, so it stays while the view is open.
    const duration = stillOpen() ? Infinity : undefined;
    toast.error(saved.error, { id: FAILED_TOAST, action, duration });
    return;
  }
  offerUndo(saved.id);
}

/** Whether the view still has unsaved changes, on screen or, once it closed, in the browser. */
function isUnsavedKept({ userId, listId, openTab }: Input, now: Input | null): boolean {
  const kept = now?.browser ?? readListViewBrowser(userId, listId, openTab?.slug ?? null);
  return Boolean(kept.unsaved);
}

/** Saves a view under a name, with its unsaved changes if it has any. */
async function saveView(
  { input, save }: Page,
  view: ResolvedListView,
  name: string,
): Promise<ListViewSaveResult> {
  const { listId, filterBar, draftQuery, draftSearch, browser } = input;
  const { unsaved } = browser;
  const draft = { filterBar, openTab: view, query: draftQuery, shownSearch: draftSearch };
  const settings = unsaved ? savedListViewSettings(draft) : { chips: storedChipsOf(view) };
  const saved = await save({ listId, ...listViewTargetInput(view.target), name, ...settings });
  if (saved.ok) toast.dismiss(FAILED_TOAST);
  if (saved.ok && unsaved) forgetSaved(input, unsaved);
  return saved;
}

/** Puts the view back as it was before the save that this page made. */
async function undoChanges({ input, save, stillOpen }: Page, savedId: string): Promise<void> {
  const { listId, openTab, savedQuery, queue } = input;
  const now = stillOpen();
  if (!now?.openTab || !openTab) return;
  if (!openTab.row) return now.resetView(savedId);
  const { target, name } = now.openTab;
  const { layout } = listViewSettingsOf(savedQuery);
  const before = { name, chips: storedChipsOf(openTab), layout };
  const saved = await queue.run(async () => {
    const result = await save({ listId, ...listViewTargetInput(target), ...before });
    if (result.ok) now.browser.clearUnsaved(now.browser.unsaved);
    return result;
  });
  if (!saved.ok) toast.error(saved.error, saved.gone ? undefined : { id: FAILED_TOAST });
}

async function createView(
  { input, save, stillOpen }: Page,
  name: string,
): Promise<ListViewSaveResult> {
  const { listId, openTab, query, queue } = input;
  const basedOn = openTab && copiedViewOrigin(openTab);
  const settings = savedListViewSettings(input);
  const saved = await queue.run(() => save({ listId, name, basedOn, ...settings }));
  const now = stillOpen();
  if (saved.ok && openTab && now && sameListViewSettings(now.query, query)) {
    await openCreatedView(input, openTab.slug, savedListViewSlug(saved.id));
  }
  return saved;
}

/** Takes away offers to undo or repeat a save of a view that is closed, reset, deleted or hidden. */
export function dismissListViewSaveToasts(): void {
  toast.dismiss(UNDO_TOAST);
  toast.dismiss(FAILED_TOAST);
}

const FAILED_TOAST = "list-view-save-failed";
const UNDO_TOAST = "list-view-updated";

function useSaveListView({ cache, listId, refetchViews }: Input) {
  // The saved-view cache helpers merge this response, so Apollo must not normalize it.
  const [runSave] = usePayloadMutation(SaveListViewDocument, { fetchPolicy: "no-cache" });
  return async (view: ListViewSaveInput): Promise<ListViewSaveResult> => {
    try {
      const { listView } = await runSave({ variables: { input: view } });
      if (!listView) return { ok: false, error: t("processes.list.saveViewFailed") };
      if (!putSavedListView(cache, listId, listView)) refetchViews();
      // Apollo hands the saved view to the page a tick later. Dropping the unsaved changes before
      // that would show the view as it was, and close the filter being picked.
      await new Promise((resolve) => setTimeout(resolve));
      return { ok: true, id: listView.id };
    } catch (error) {
      const refusal =
        error instanceof PayloadFailure
          ? (error.payloadError as { __typename?: string; message?: string })
          : undefined;
      const gone = refusal?.__typename === "NotFoundError";
      // Its tab goes away, and the toasts about it with the tab.
      if (gone) refetchViews();
      return { ok: false, error: refusal?.message ?? t("processes.list.saveViewFailed"), gone };
    }
  };
}

/**
 * Drops changes that are saved, unless the view changed since. A filter without a value yet stays
 * on screen, but no longer in the browser, where it would hide changes from other devices.
 */
function forgetSaved({ browser }: Input, saved: UnsavedListView): void {
  if ((saved.chips ?? []).every(hasValue)) browser.clearUnsaved(saved);
  else browser.forgetUnsaved(saved);
}

/** Opens a new view with the folded groups and widths of the one it came from. */
async function openCreatedView(input: Input, origin: string, created: string): Promise<void> {
  const { enabled, userId, listId, query, viewsPending, viewsFailed, navigate } = input;
  const storage = browserStorage();
  if (userId) copyListViewBrowserState(storage, userId, listId, origin, created, query.folded);
  await navigate({ view: created, ...clearedListSearch() });
  // Once it is open: a plain address without the new tab yet would remember its first view instead.
  if (userId && listViewMemoryAllowed(enabled, userId, viewsPending, viewsFailed)) {
    setLastSelectedListView(storage, userId, listId, created);
  }
}
