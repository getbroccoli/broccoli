import { useBlocker } from "@tanstack/react-router";
import { useRef } from "react";

/**
 * Asks before leaving a stack with unsaved changes; `finish` marks the change saved or dropped and
 * closes. A save in flight keeps the stack open, so its refusal still shows.
 */
export function useUnsavedChanges(changes: number, onClose: () => void) {
  const done = useRef(false);
  const blocker = useBlocker({
    shouldBlockFn: () => !done.current && changes > 0,
    enableBeforeUnload: () => !done.current && changes > 0,
    withResolver: true,
  });
  return {
    blocker,
    finish: () => {
      done.current = true;
      onClose();
    },
  };
}
