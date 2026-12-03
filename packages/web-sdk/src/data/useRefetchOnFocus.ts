import { useEffect } from "react";

/**
 * Refetches when the window receives focus. The query must expose failures through its error state,
 * since this hook consumes rejected promises.
 */
export function useRefetchOnFocus(refetch: () => Promise<unknown>): void {
  useEffect(() => {
    const onFocus = () => void refetch().catch(() => undefined);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refetch]);
}
