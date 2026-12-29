import { useEffect, useEffectEvent, useRef } from "react";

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
  const readAgain = useEffectEvent(refetch);
  useEffect(() => {
    const next = { revision, reset, resetting };
    const changed = listReadsAgain(at.current, next);
    if (changed && loading) return;
    at.current = next;
    if (changed) void readAgain();
  }, [revision, reset, resetting, loading]);
}
