import { createContext } from "react";

export type ListCount = { rows: number; more: boolean; keepVisible?: boolean };

/** How a tab learns its first list's row count and whether it holds the main list. */
export const TabRows = createContext<{
  claim(list: object): void;
  report(list: object, count: ListCount): void;
  keepVisible(): () => void;
} | null>(null);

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
