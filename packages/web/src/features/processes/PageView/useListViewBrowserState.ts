import { useState } from "react";

import { browserStorage, readListViewBrowser } from "./listViewBrowser";
import { type ListViewLayout, listViewFoldedKey, listViewLayoutKey } from "./listViewLayout";

type BrowserState = {
  identity: string;
  layout?: ListViewLayout;
  folded?: string[];
};

/** The browser-only layout and folded groups of the open view, reset when the view changes. */
export function useListViewBrowserState(
  userId: string | undefined,
  listId: string,
  slug: string | null,
) {
  const identity = userId && slug ? `${userId}\u0000${listId}\u0000${slug}` : "";
  const [state, setState] = useState<BrowserState>(() => ({
    identity,
    ...readListViewBrowser(userId, listId, slug),
  }));
  const current =
    state.identity === identity
      ? state
      : { identity, ...readListViewBrowser(userId, listId, slug) };
  if (state.identity !== identity) setState(current);
  const writeLayout = (layout: ListViewLayout) => {
    if (!userId || !slug) return;
    browserStorage().setItem(listViewLayoutKey(userId, listId, slug), JSON.stringify(layout));
    setState((previous) => ({ ...previous, layout }));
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
  const clear = () =>
    setState((previous) => ({ ...previous, layout: undefined, folded: undefined }));
  return {
    layout: current.layout,
    folded: current.folded,
    writeLayout,
    writeFolded,
    clearFolded,
    clear,
  };
}
