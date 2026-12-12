import { useEffect, useState } from "react";

/** How often a pending release or revert rereads its status. */
const POLL_MS = 2_000;

/** How long a lost response may wait for its request to appear in the authoritative state. */
const DISCOVERY_MS = 30_000;

/** Polls while a request may be in progress, then stops. */
export function useStatusPolling(
  enabled: boolean,
  startPolling: (ms: number) => void,
  stopPolling: () => void,
) {
  useEffect(() => {
    if (!enabled) return;
    startPolling(POLL_MS);
    return stopPolling;
  }, [enabled, startPolling, stopPolling]);
}

/** True while a pending request may still appear in the authoritative state. */
export function useDiscoveryWindow(pending: object | null, duration = DISCOVERY_MS): boolean {
  const [settled, setSettled] = useState<object | null>(null);
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setSettled(pending), duration);
    return () => clearTimeout(timer);
  }, [pending, duration]);
  return pending !== null && settled !== pending;
}
