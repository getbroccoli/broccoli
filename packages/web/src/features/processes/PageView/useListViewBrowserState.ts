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
  const clearUnsaved = () => {
    if (!userId || !slug) return;
    removeUnsavedListView(browserStorage(), userId, listId, slug);
    // The next view may be open already, with unsaved changes of its own.
    setState((previous) =>
      previous.identity === identity ? { ...previous, unsaved: undefined } : previous,
    );
  };
  const writeFolded = (folded: string[]) => {
    if (!userId || !slug) return;
    browserStorage().setItem(listViewFoldedKey(userId, listId, slug), JSON.stringify(folded));
    setState((previous) => ({ ...previous, folded }));
  };
  const clearFolded = () => {
    if (!userId || !slug) return;
    browserStorage().removeItem(listViewFoldedKey(userId, listId, slug));
    setState((previous) => ({ ...previous, folded: undefined }));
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
    clearUnsaved,
    writeFolded,
    clearFolded,
    reset,
  };
}
