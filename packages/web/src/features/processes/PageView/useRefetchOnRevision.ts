import { useEffect, useRef } from "react";

/** Refetches a list's rows when a live record revision or an access reset changes. */
export function useRefetchOnRevision(
  refetch: () => Promise<unknown>,
  loading: boolean,
  revision: number,
  reset: number,
) {
  const at = useRef({ revision, reset });
  useEffect(() => {
    const changed = at.current.revision !== revision || at.current.reset !== reset;
    if (!changed) return;
    at.current = { revision, reset };
    if (!loading) void refetch();
    // Only a new live revision or access reset re-reads the rows and total.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision, reset]);
}
