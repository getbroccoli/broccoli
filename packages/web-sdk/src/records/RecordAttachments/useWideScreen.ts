import { useEffect, useEffectEvent, useState } from "react";

/** The app's `lg` breakpoint, from which the side preview sits beside the list. */
const WIDE_SCREEN = "(min-width: 64rem)";

/**
 * Whether the viewport is at the app's `lg` breakpoint or wider, following resizes. A preview that
 * fills the screen or the page keeps its layout until another opens, as a new layout reloads it.
 */
export function useWideScreen(openedId: string | null, expanded: boolean): boolean {
  const [layout, setLayout] = useState(() => ({ openedId, wide: isWide() }));
  if (layout.openedId !== openedId) setLayout({ openedId, wide: isWide() });
  // Leaving full screen is no reason to look again: Escape ends it before the window shrinks back.
  const follow = useEffectEvent(() => {
    if (!expanded && !document.fullscreenElement) setLayout({ openedId, wide: isWide() });
  });
  useEffect(() => {
    const query = window.matchMedia(WIDE_SCREEN);
    query.addEventListener("change", follow);
    return () => query.removeEventListener("change", follow);
  }, []);
  return layout.wide;
}

function isWide(): boolean {
  return window.matchMedia(WIDE_SCREEN).matches;
}
