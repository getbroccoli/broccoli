import { type RefObject, useSyncExternalStore } from "react";

/** Whether this element fills the browser's own full screen, which Escape and browser controls end too. */
export function useNativeFullScreen(element: RefObject<HTMLElement | null>): boolean {
  return useSyncExternalStore(
    followFullScreen,
    () => element.current !== null && document.fullscreenElement === element.current,
  );
}

function followFullScreen(onChange: () => void) {
  document.addEventListener("fullscreenchange", onChange);
  return () => document.removeEventListener("fullscreenchange", onChange);
}
