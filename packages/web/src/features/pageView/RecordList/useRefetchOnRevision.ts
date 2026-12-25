import { useEffect, useRef } from "react";

import { listReadsAgain } from "./recordListTotal";

/**
 * Refetches a list's rows when a live record revision changes or an access reset settles. A change
 * during a read waits for its end: the server may have read the rows before it.
 */
export function useRefetchOnRevision(
  refetch: () => Promise<unknown>,
  loading: boolean,
  revision: number,
  reset: number,
  resetting: boolean,
) {
  const at = useRef({ revision, reset, resetting });
  useEffect(() => {
    const next = { revision, reset, resetting };
    const changed = listReadsAgain(at.current, next);
    if (changed && loading) return;
    at.current = next;
    if (changed) void refetch();
    // Only a new live revision or the end of an access reset re-reads the rows and total.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision, reset, resetting, loading]);
}
