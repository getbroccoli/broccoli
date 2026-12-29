import { useRef, useSyncExternalStore } from "react";

/** The app's `lg` breakpoint, from which the side preview sits beside the list. */
const WIDE_SCREEN = "(min-width: 64rem)";

/**
 * Whether the viewport is at the app's `lg` breakpoint or wider, following resizes. Browser full
 * screen keeps the last answer, as a new layout would remove the preview that fills the screen.
 */
export function useWideScreen(): boolean {
  const lastAnswer = useRef<boolean | null>(null);
  return useSyncExternalStore(followWidth, () => {
    if (lastAnswer.current === null || !document.fullscreenElement) {
      lastAnswer.current = window.matchMedia(WIDE_SCREEN).matches;
    }
    return lastAnswer.current;
  });
}

function followWidth(onChange: () => void) {
  const query = window.matchMedia(WIDE_SCREEN);
  query.addEventListener("change", onChange);
  document.addEventListener("fullscreenchange", onChange);
  return () => {
    query.removeEventListener("change", onChange);
    document.removeEventListener("fullscreenchange", onChange);
  };
}
