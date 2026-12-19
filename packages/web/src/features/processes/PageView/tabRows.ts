import { createContext, use, useEffect, useRef } from "react";

export type ListCount = { rows: number; more: boolean; keepVisible?: boolean };

/** How a tab learns its first list's row count, and whether that list asks to stay visible. */
export const TabRows = createContext<{
  claim(list: object): void;
  report(list: object, count: ListCount): void;
  keepVisible(): () => void;
} | null>(null);

/** The parts of a list that show whether the viewer narrowed it. */
export type ListNarrowing = {
  search: string | undefined;
  viewerFilter: readonly unknown[];
  view: string | null;
  filterFreeView: string | null | undefined;
};

/**
 * An empty `hideWhenEmpty` tab stays only while the viewer narrowed this list and can still clear it.
 * A list that merely offers views or a filter bar does not count: with no rows it hides.
 */
export function viewerNarrowedList(
  list: ListNarrowing,
  viewer: { chipFilters: readonly unknown[] },
): boolean {
  if (list.search || list.viewerFilter.length > 0 || viewer.chipFilters.length > 0) return true;
  return list.view != null && list.filterFreeView != null && list.view !== list.filterFreeView;
}

/** What a tab shows: the port's full total without a plus when known, else the first page's rows and whether more follow. */
export function tabCountOf(
  total: number | null | undefined,
  rows: number | undefined,
  more: boolean,
): ListCount | undefined {
  if (total != null) return { rows: total, more: false };
  return rows === undefined ? undefined : { rows, more };
}

/** The first list of a tab counts it, using the port's total when known or the first page of rows. */
export function useTabRowCount(
  rows: number | undefined,
  more: boolean,
  keepsVisible: boolean,
  total?: number | null,
  suspended = false,
) {
  const tab = use(TabRows);
  const list = useRef({});
  useEffect(() => tab?.claim(list.current), [tab]);
  useEffect(() => (keepsVisible ? tab?.keepVisible() : undefined), [tab, keepsVisible]);
  useEffect(() => {
    if (suspended) return;
    const count = tabCountOf(total, rows, more);
    if (count) tab?.report(list.current, count);
  }, [tab, total, rows, more, suspended]);
}

/** The counts after a tab reports: the same object when the tab already holds this count. */
export function nextTabCounts(
  counts: Record<string, ListCount>,
  slug: string,
  count: ListCount,
): Record<string, ListCount> {
  const held = counts[slug];
  return held?.rows === count.rows &&
    held.more === count.more &&
    held.keepVisible === count.keepVisible
    ? counts
    : { ...counts, [slug]: count };
}

/** Where a tab sends its first list's count, by the tab's slug: the Tabs holds the counts. */
export const TabCounts = createContext<(slug: string, count: ListCount) => void>(() => {});
