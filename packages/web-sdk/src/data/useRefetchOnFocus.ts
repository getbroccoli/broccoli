import { useEffect } from "react";

/** Reads a query again when the person returns after changes in another tab or app. */
export function useRefetchOnFocus(refetch: () => Promise<unknown>): void {
  useEffect(() => {
    // The query exposes failures through its error state.
    const onFocus = () => void refetch().catch(() => undefined);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refetch]);
}
