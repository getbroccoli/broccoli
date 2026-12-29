import { useCallback, useState } from "react";

import { useOptionalViewer } from "../../session";

import { widthsFromStorage, widthsStorageKey } from "./tableColumns";

/**
 * The widths of a table's columns, kept in the browser per person and table. One without a known
 * person saves nothing; a browser that refuses storage just forgets the widths.
 */
export function useSavedWidths(listId: string | undefined, fallbackListId?: string) {
  const userId = useOptionalViewer()?.id;
  const ownKey = listId && userId ? widthsStorageKey(userId, listId) : undefined;
  const fallbackKey =
    listId && fallbackListId && userId ? widthsStorageKey(userId, fallbackListId) : undefined;
  const identity = ownKey ? `${ownKey}|${fallbackKey ?? ""}` : "";
  const [stored, setStored] = useState(() => ({
    identity,
    widths: read(ownKey, fallbackKey),
  }));
  if (stored.identity !== identity) {
    setStored({ identity, widths: read(ownKey, fallbackKey) });
  }
  const save = useCallback(
    (next: Record<string, number>) => {
      setStored({ identity, widths: next });
      if (!ownKey) return;
      try {
        localStorage.setItem(ownKey, JSON.stringify(next));
      } catch {
        // Storage may be full or refused; the widths then last until the page closes.
      }
    },
    [identity, ownKey],
  );
  return { widths: stored.widths, save };
}

function read(ownKey: string | undefined, fallbackKey: string | undefined): Record<string, number> {
  try {
    return widthsFromStorage(
      ownKey ? localStorage.getItem(ownKey) : null,
      fallbackKey ? localStorage.getItem(fallbackKey) : null,
    );
  } catch {
    return {};
  }
}
