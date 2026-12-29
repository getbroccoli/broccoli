import { useState } from "react";

import { browserStorage, readListViewBrowser } from "./listViewBrowser";
import {
  listViewFoldedKey,
  listViewLayoutKey,
  removeUnsavedListView,
  type UnsavedListView,
} from "./listViewLayout";

type BrowserState = {
  identity: string;
  unsaved?: UnsavedListView;
  folded?: string[];
};

/** The unsaved changes and folded groups of the open view, reset when the view changes. */
export function useListViewBrowserState(
  userId: string | undefined,
  listId: string,
  slug: string | null,
) {
  const identity = userId && slug ? `${userId}\u0000${listId}\u0000${slug}` : "";
  const read = (): BrowserState => ({ identity, ...readListViewBrowser(userId, listId, slug) });
  const [state, setState] = useState(read);
  const [revision, setRevision] = useState(0);
  const current = state.identity === identity ? state : read();
  if (state.identity !== identity) setState(current);
  const writeUnsaved = (unsaved: UnsavedListView) => {
    if (!userId || !slug) return;
    browserStorage().setItem(listViewLayoutKey(userId, listId, slug), JSON.stringify(unsaved));
    setState((previous) => ({ ...previous, unsaved }));
  };
  const forgetUnsaved = (held: UnsavedListView | undefined) => {
    if (userId && slug) forgetStoredUnsaved(userId, listId, slug, held);
  };
  /** Drops changes from the storage and the screen, unless newer ones replaced them. */
  const clearUnsaved = (held: UnsavedListView | undefined) => {
    forgetUnsaved(held);
    setState((previous) => withoutUnsaved(previous, identity, held));
  };
  const writeFolded = (folded: string[]) => {
    if (!userId || !slug) return;
    browserStorage().setItem(listViewFoldedKey(userId, listId, slug), JSON.stringify(folded));
    setState((previous) => ({ ...previous, folded }));
  };
  const clearFolded = () => {
    if (!userId || !slug) return;
    browserStorage().removeItem(listViewFoldedKey(userId, listId, slug));
    setState((previous) => withoutFolded(previous, identity));
  };
  const reset = () => {
    setState((previous) => ({ ...previous, unsaved: undefined, folded: undefined }));
    setRevision((value) => value + 1);
  };
  return {
    unsaved: current.unsaved,
    folded: current.folded,
    revision,
    writeUnsaved,
    forgetUnsaved,
    clearUnsaved,
    writeFolded,
    clearFolded,
    reset,
  };
}

/** Removes these changes from the browser's storage, unless newer ones replaced them there. */
function forgetStoredUnsaved(
  userId: string,
  listId: string,
  slug: string,
  held: UnsavedListView | undefined,
) {
  const storage = browserStorage();
  if (storage.getItem(listViewLayoutKey(userId, listId, slug)) !== JSON.stringify(held)) return;
  removeUnsavedListView(storage, userId, listId, slug);
}

/** The state without these changes; the next view may be open already, with changes of its own. */
function withoutUnsaved(
  state: BrowserState,
  identity: string,
  held: UnsavedListView | undefined,
): BrowserState {
  const isHeld =
    state.identity === identity && JSON.stringify(state.unsaved) === JSON.stringify(held);
  return isHeld ? { ...state, unsaved: undefined } : state;
}

/** The state without folded groups, unless another view is open by now. */
function withoutFolded(state: BrowserState, identity: string): BrowserState {
  return state.identity === identity ? { ...state, folded: undefined } : state;
}
