import { createContext, use, useEffect, useRef } from "react";

export type ListCount = { rows: number; more: boolean; keepVisible?: boolean };

/** How a tab learns its first list's row count and whether it holds the main list. */
export const TabRows = createContext<{
  claim(list: object): void;
  report(list: object, count: ListCount): void;
  keepVisible(): () => void;
} | null>(null);

/** The first list of a tab counts it, using the first page of rows. */
export function useTabRowCount(rows: number | undefined, more: boolean, keepsVisible: boolean) {
  const tab = use(TabRows);
  const list = useRef({});
  useEffect(() => tab?.claim(list.current), [tab]);
  useEffect(() => (keepsVisible ? tab?.keepVisible() : undefined), [tab, keepsVisible]);
  useEffect(() => {
    if (rows !== undefined) tab?.report(list.current, { rows, more });
  }, [tab, rows, more]);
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
