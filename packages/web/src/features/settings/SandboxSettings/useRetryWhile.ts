import { useEffect, useRef } from "react";

/** Calls `attempt` every `everyMs` while `active`; the latest `attempt` runs each time. */
export function useRetryWhile(active: boolean, everyMs: number, attempt: () => void): void {
  const latest = useRef(attempt);
  useEffect(() => {
    latest.current = attempt;
  });
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => latest.current(), everyMs);
    return () => clearInterval(timer);
  }, [active, everyMs]);
}
