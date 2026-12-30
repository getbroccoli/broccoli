import { useRouter } from "@tanstack/react-router";
import { useEffect, type RefObject } from "react";

import { isOverlayOpen } from "./isOverlayOpen";
import { pageStaysOpen } from "./pageStaysOpen";

/** How far a page is scrolled: itself, and the table whose rows scroll inside it. */
type Offsets = { page: number; rows: number };

/** What a person does to move the page themselves, which ends the wait for its rows. */
const TAKES_OVER = ["wheel", "touchstart", "pointerdown", "keydown"];

/**
 * Going back to a page returns to where it was scrolled; a page opened anew starts at its top, or
 * at the heading its address names. A page under a panel stays where it is.
 */
export function useScrollReturn(page: RefObject<HTMLElement | null>): void {
  const router = useRouter();

  useEffect(() => {
    // By history entry, so the same list opened twice keeps two places.
    const left = new Map<string, Offsets>();
    const matchIds = () => router.state.matches.map(({ id }) => id);
    let shown = matchIds();
    let panelWasOpen = false;
    let waiting: AbortController | undefined;
    const unsubscribes = [
      router.subscribe("onBeforeLoad", ({ fromLocation, pathChanged }) => {
        panelWasOpen = isOverlayOpen();
        const key = fromLocation?.state.__TSR_key;
        if (key && pathChanged && page.current) left.set(key, offsetsOf(page.current));
      }),
      router.subscribe("onRendered", ({ fromLocation, toLocation, pathChanged }) => {
        const before = shown;
        shown = matchIds();
        if (!fromLocation || !pathChanged || !page.current) return;
        // A page can also open with a dialog of its own.
        if (pageStaysOpen(before, shown, panelWasOpen && isOverlayOpen())) return;
        waiting?.abort();
        const offsets = left.get(toLocation.state.__TSR_key ?? "");
        if (!offsets && toLocation.hash) return;
        waiting = new AbortController();
        scrollOnceShown(page.current, offsets ?? { page: 0, rows: 0 }, waiting);
      }),
    ];
    return () => {
      unsubscribes.forEach((unsubscribe) => unsubscribe());
      waiting?.abort();
    };
  }, [router, page]);
}

function offsetsOf(page: HTMLElement): Offsets {
  return { page: page.scrollTop, rows: shownRows(page)?.scrollTop ?? 0 };
}

/** Scrolls as its rows come in, until the page is long enough or the person moves it. */
function scrollOnceShown(page: HTMLElement, offsets: Offsets, waiting: AbortController) {
  const { signal } = waiting;
  if (scrollTo(page, offsets)) return;
  const observer = new MutationObserver(() => {
    if (scrollTo(page, offsets)) waiting.abort();
  });
  observer.observe(page, { childList: true, subtree: true });
  signal.addEventListener("abort", () => observer.disconnect());
  for (const event of TAKES_OVER) window.addEventListener(event, () => waiting.abort(), { signal });
}

/** Whether the page is as far down as asked, not stopped short by its end. */
function scrollTo(page: HTMLElement, offsets: Offsets): boolean {
  const rows = shownRows(page);
  page.scrollTop = offsets.page;
  if (rows) rows.scrollTop = offsets.rows;
  // A pixel of slack: a zoomed browser rounds offsets.
  return page.scrollTop >= offsets.page - 1 && (rows?.scrollTop ?? 0) >= offsets.rows - 1;
}

/** The rows of the table in sight; one in a hidden tab has no height. */
function shownRows(page: HTMLElement): HTMLElement | undefined {
  return [...page.querySelectorAll<HTMLElement>("[data-rows-scroll]")].find(
    (rows) => rows.offsetHeight > 0,
  );
}
