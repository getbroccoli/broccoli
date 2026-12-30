/** The tabs only people who pay claims see. */
type EveryonesTab = "everyones-claims" | "everyones-expenses";

/** What the shared record list keeps in the address; the list itself drops a value it can't use. */
const LIST_KEYS = ["view", "chips", "q", "sort", "columns", "group", "folded"] as const;
type ListSearch = { [K in (typeof LIST_KEYS)[number]]?: unknown };

/** The Expenses page's search: the tab shown, My expenses by default, and what its list keeps. */
export type ExpensesSearch = ListSearch & { tab?: "claims" | EveryonesTab };

export function isEveryonesTab(tab: unknown): tab is EveryonesTab {
  return tab === "everyones-claims" || tab === "everyones-expenses";
}

/** Reads the Expenses page's search; an unknown tab shows My expenses. */
export function expensesSearch(search: Record<string, unknown>): ExpensesSearch {
  return {
    ...(search.tab === "claims" || isEveryonesTab(search.tab) ? { tab: search.tab } : {}),
    ...Object.fromEntries(
      LIST_KEYS.filter((key) => search[key] !== undefined).map((key) => [key, search[key]]),
    ),
  };
}

/** The search the viewer gets: without paying claims, everyone's tabs open My expenses afresh. */
export function allowedSearch(search: ExpensesSearch, canPay: boolean): ExpensesSearch {
  return isEveryonesTab(search.tab) && !canPay ? {} : search;
}

/** The search that opens what a `/management/expenses` address, everyone's before the tabs, showed. */
export function formerManagementSearch(search: Record<string, unknown>): ExpensesSearch {
  return {
    ...(typeof search.view === "string" ? { view: search.view } : {}),
    tab: search.tab === "expenses" ? "everyones-expenses" : "everyones-claims",
  };
}
