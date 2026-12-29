import { managementSearch, type ManagementSearch } from "./managementSearch";

/** The tabs only people who pay claims see. */
type EveryonesTab = "everyones-claims" | "everyones-expenses";

/**
 * The Expenses page's search: the tab shown, My expenses by default, and which of its rows show:
 * every expense on My expenses, or the view and filters of everyone's claims.
 */
export type ExpensesSearch = ManagementSearch & { tab?: "claims" | EveryonesTab };

export function isEveryonesTab(tab: unknown): tab is EveryonesTab {
  return tab === "everyones-claims" || tab === "everyones-expenses";
}

/** Reads the Expenses page's search; anything else shows not-claimed expenses. */
export function expensesSearch(search: Record<string, unknown>): ExpensesSearch {
  if (isEveryonesTab(search.tab)) return { tab: search.tab, ...managementSearch(search) };
  return {
    ...(search.tab === "claims" ? { tab: "claims" } : {}),
    ...(search.view === "all" ? { view: "all" } : {}),
    ...(typeof search.after === "string" && search.after ? { after: search.after } : {}),
  };
}

/** The search the viewer gets: without paying claims, everyone's tabs open My expenses afresh. */
export function allowedSearch(search: ExpensesSearch, canPay: boolean): ExpensesSearch {
  return isEveryonesTab(search.tab) && !canPay ? {} : search;
}

/** The search that opens what a `/management/expenses` address, everyone's before the tabs, showed. */
export function formerManagementSearch(search: Record<string, unknown>): ExpensesSearch {
  return {
    ...managementSearch(search),
    tab: search.tab === "expenses" ? "everyones-expenses" : "everyones-claims",
  };
}
