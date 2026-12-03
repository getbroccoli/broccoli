import type { ObservableQuery } from "@apollo/client";
import { useEffect } from "react";

/**
 * Refetches when the window receives focus. The query must expose failures through its error state,
 * since this hook consumes rejected promises.
 */
export function useRefetchOnFocus(
  query: Pick<ObservableQuery, "getCurrentResult" | "refetch">,
): void {
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const pending = query.getCurrentResult().loading;
      await query.refetch().catch(() => undefined);
      // An in-flight read may predate the change; let it finish before reading the new state.
      if (pending && active) await query.refetch().catch(() => undefined);
    };
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      active = false;
      window.removeEventListener("focus", onFocus);
    };
  }, [query]);
}
