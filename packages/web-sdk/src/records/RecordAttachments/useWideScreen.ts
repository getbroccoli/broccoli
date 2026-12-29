import { useSyncExternalStore } from "react";

/** The app's `lg` breakpoint, from which the side preview sits beside the list. */
const WIDE_SCREEN = "(min-width: 64rem)";

/** Whether the viewport is at the app's `lg` breakpoint or wider, following resizes. */
export function useWideScreen(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(WIDE_SCREEN);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(WIDE_SCREEN).matches,
  );
}
