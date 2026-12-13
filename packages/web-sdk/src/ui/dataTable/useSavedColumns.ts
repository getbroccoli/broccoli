import { useCallback, useState } from "react";

import { useOptionalViewer } from "../../session";

import {
  type ColumnsState,
  arrangeColumns,
  columnsStorageKey,
  parseColumnsState,
} from "./tableColumns";

/**
 * A table's column choice, kept in the browser per person and table. Without a table id or a
 * known person nothing is saved; a browser that refuses storage just forgets the choice.
 */
export function useSavedColumns(tableId: string | undefined, ids: string[]) {
  const userId = useOptionalViewer()?.id;
  const key = tableId && userId ? columnsStorageKey(userId, tableId) : undefined;
  const [state, setState] = useState<ColumnsState | undefined>(() => read(key));
  const arranged = arrangeColumns(ids, state);
  const save = useCallback(
    (next: ColumnsState | undefined) => {
      // Columns not on screen now, such as fields still loading, keep their saved place.
      const kept = next && {
        order: [...next.order, ...(state?.order ?? []).filter((id) => !next.order.includes(id))],
        hidden: [...next.hidden, ...(state?.hidden ?? []).filter((id) => !next.order.includes(id))],
      };
      setState(kept);
      if (key) write(key, kept);
    },
    [key, state],
  );
  return { arranged, save };
}

function read(key: string | undefined) {
  try {
    return key ? parseColumnsState(localStorage.getItem(key)) : undefined;
  } catch {
    return undefined;
  }
}

function write(key: string, state: ColumnsState | undefined) {
  try {
    if (state) localStorage.setItem(key, JSON.stringify(state));
    else localStorage.removeItem(key);
  } catch {
    // Storage may be full or refused; the choice then lasts until the page closes.
  }
}
