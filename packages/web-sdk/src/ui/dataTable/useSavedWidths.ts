import { useCallback, useState } from "react";

import { useOptionalViewer } from "../../session";

import { parseWidths, widthsStorageKey } from "./tableColumns";

/**
 * The widths of a table's columns, kept in the browser per person and table. One without a known
 * person saves nothing; a browser that refuses storage just forgets the widths.
 */
export function useSavedWidths(listId: string | undefined) {
  const userId = useOptionalViewer()?.id;
  const key = listId && userId ? widthsStorageKey(userId, listId) : undefined;
  const [widths, setWidths] = useState<Record<string, number>>(() => read(key));
  const save = useCallback(
    (next: Record<string, number>) => {
      setWidths(next);
      if (!key) return;
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Storage may be full or refused; the widths then last until the page closes.
      }
    },
    [key],
  );
  return { widths, save };
}

function read(key: string | undefined): Record<string, number> {
  try {
    return key ? parseWidths(localStorage.getItem(key)) : {};
  } catch {
    return {};
  }
}
