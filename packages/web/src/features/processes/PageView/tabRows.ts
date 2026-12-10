import { createContext } from "react";

export type ListCount = { rows: number; more: boolean };

/** How a tab learns its first list's row count: the list claims the tab once, then reports. */
export const TabRows = createContext<{
  claim(list: object): void;
  report(list: object, count: ListCount): void;
} | null>(null);

/** Where a tab sends its first list's count, by the tab's slug: the Tabs holds the counts. */
export const TabCounts = createContext<(slug: string, count: ListCount) => void>(() => {});
