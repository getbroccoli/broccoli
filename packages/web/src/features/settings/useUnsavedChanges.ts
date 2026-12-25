import { useBlocker, useRouter, useRouterState } from "@tanstack/react-router";
import { useRef } from "react";

/**
 * Asks before leaving an editor with unsaved changes; `finish` marks the change saved or dropped and
 * closes the editor. A slow save can come back after the reader left for another record, so
 * `finish` never closes that one.
 */
export function useUnsavedChanges(changes: number, onClose: () => void) {
  const router = useRouter();
  const openedAt = useRouterState({
    select: ({ resolvedLocation }) => resolvedLocation?.state.__TSR_key,
  });
  const done = useRef(false);
  const blocker = useBlocker({
    shouldBlockFn: () => !done.current && changes > 0,
    enableBeforeUnload: () => !done.current && changes > 0,
    withResolver: true,
  });
  return {
    blocker,
    finish: () => {
      if (router.latestLocation.state.__TSR_key !== openedAt) return;
      done.current = true;
      onClose();
    },
  };
}
