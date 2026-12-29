import type { FocusEvent } from "react";

/** Keeps the open tab in sight, also when the font widens the row or the screen turns. */
export function keepTabInSight(tab: HTMLElement | null) {
  const row = tab?.parentElement;
  if (!tab || !row?.parentElement) return;
  const observer = new ResizeObserver(() => showTab(tab));
  observer.observe(row);
  observer.observe(row.parentElement);
  return () => observer.disconnect();
}

/** Only from the keyboard: a tab that moves under the mouse loses its click. */
export function showFocusedTab({ currentTarget }: FocusEvent<HTMLElement>) {
  if (currentTarget.matches(":focus-visible")) showTab(currentTarget);
}

/** Scrolls the row of tabs only: scrollIntoView would also move the page. */
function showTab(tab: HTMLElement) {
  const strip = tab.parentElement?.parentElement;
  if (!strip) return;
  const seen = strip.getBoundingClientRect();
  const box = tab.getBoundingClientRect();
  strip.scrollLeft += Math.max(0, box.right - seen.right) || Math.min(0, box.left - seen.left);
}
