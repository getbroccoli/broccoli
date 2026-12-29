import { z } from "zod";

import type { EmployeeListSearch } from "../employeeListSearch";

/**
 * The search params of a person's panel: which tab is open and which changes History shows. Each
 * falls back on its own, so a hand-edited URL still opens the panel.
 */
export const employeePanelSearch = z.object({
  // Any module's tab may be open, so the panel accepts every id and falls back to the ones it shows;
  // a value that is not text, such as `?tab=123`, opens Overview.
  tab: z.string().default("overview").catch("overview"),
  changes: z.enum(["all", "employmentTerms", "details"]).default("all").catch("all"),
});

export type EmployeePanelSearch = z.infer<typeof employeePanelSearch>;

/** The defaults, left out of the URL. */
export const DEFAULT_EMPLOYEE_PANEL_SEARCH = { tab: "overview", changes: "all" } as const;

/** The ids of a person's panel tabs that no module adds; a module's tab may not take one. */
export const CORE_PERSON_TAB_IDS = [
  DEFAULT_EMPLOYEE_PANEL_SEARCH.tab,
  "documents",
  "terms",
  "history",
] as const;

/** The tab to show: the one asked for when the panel shows it, else Overview. */
export function shownTab(asked: string, shownTabs: readonly string[]): string {
  return shownTabs.includes(asked) ? asked : "overview";
}

/** The People list's own search, leaving the panel's tab and filter behind when the panel closes. */
export function listSearchOf({
  q,
  sort,
  dir,
  after,
  filter,
  group,
  folded,
}: Partial<EmployeeListSearch>) {
  return { q, sort, dir, after, filter, group, folded };
}
