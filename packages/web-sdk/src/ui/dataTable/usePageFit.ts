import { type RefObject, useLayoutEffect, useRef } from "react";

/** Marks the element a page scrolls in: the app's card and a setup step's body. */
const PAGE = "[data-page-scroll]";

/** The app's `md` breakpoint. */
const DESKTOP = "(min-width: 48rem)";

/** Holds the column names and three rows; with less room the page scrolls. */
const MIN_ROWS_HEIGHT = 160;

/**
 * Fits a table that ends its page into the window, so its rows scroll in the viewport and the page does
 * not. A table with content under it or a tall column beside it, in a short window or on a phone has no
 * limit: the page scrolls.
 */
export function usePageFit(viewport: RefObject<HTMLElement | null>) {
  const table = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const section = table.current;
    const rows = viewport.current;
    const page = section?.closest<HTMLElement>(PAGE);
    if (!section || !rows || !page) return;
    // Set on the element, not in state: a tab's first show would paint one frame at full height.
    const fit = () => {
      // A table in a hidden tab has no place yet.
      if (section.offsetHeight === 0) return;
      const room = roomFor(section, page);
      const rowsRoom = room - (section.offsetHeight - rows.offsetHeight);
      section.style.maxHeight = rowsRoom >= MIN_ROWS_HEIGHT ? `${room}px` : "";
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(page);
    // Shrinks when the toolbar wraps, even while the table keeps its height.
    observer.observe(rows);
    // Grows and shrinks with whatever stands above the table.
    if (page.firstElementChild) observer.observe(page.firstElementChild);
    return () => observer.disconnect();
  }, [viewport]);
  return table;
}

/** Whether nothing stands under a list on its page, so loading more rows pushes nothing away. */
export function endsPage(list: HTMLElement): boolean {
  const page = list.closest<HTMLElement>(PAGE);
  return !page || spaceBelow(list, page) !== null;
}

/** The padding between the table and the end of its page, or null when other content stands there. */
function spaceBelow(section: HTMLElement, page: HTMLElement): number | null {
  let padding = 0;
  for (let part = section; part !== page; part = part.parentElement!) {
    for (let next = part.nextElementSibling; next; next = next.nextElementSibling) {
      if (takesSpace(next)) return null;
    }
    padding += parseFloat(getComputedStyle(part.parentElement!).paddingBottom);
  }
  return padding;
}

/** Whether an element pushes the page down: not a hidden one, nor an overlay such as a drop area. */
function takesSpace(element: Element): boolean {
  const { position } = getComputedStyle(element);
  return (
    element.getBoundingClientRect().height > 0 && position !== "absolute" && position !== "fixed"
  );
}

/** The height left for the table, or 0 where the page scrolls. Its own rows never change it. */
function roomFor(section: HTMLElement, page: HTMLElement): number {
  const below = spaceBelow(section, page);
  if (below === null || !window.matchMedia(DESKTOP).matches) return 0;
  const end = page.getBoundingClientRect().top - page.scrollTop + page.clientHeight - below;
  if (reachesPast(end, section, page)) return 0;
  return Math.floor(end - section.getBoundingClientRect().top);
}

/** Whether a column beside the table, such as a record page's side, makes the page scroll anyway. */
function reachesPast(end: number, section: HTMLElement, page: HTMLElement): boolean {
  for (let part = section; part !== page; part = part.parentElement!) {
    for (let before = part.previousElementSibling; before; before = before.previousElementSibling) {
      // The sticky page header moves with the scroll, so its place says nothing about the page's length.
      const sticky = getComputedStyle(before).position === "sticky";
      if (!sticky && takesSpace(before) && before.getBoundingClientRect().bottom > end) return true;
    }
  }
  return false;
}
