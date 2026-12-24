/** The Expenses page's search: the tab shown, and on My expenses whether every expense shows. */
export type ExpensesSearch = {
  tab?: "claims";
  view?: "all";
  /** The cursor the shown page starts after; a changed tab or view drops it. */
  after?: string;
};

/** Reads the Expenses page's search; anything else shows not-claimed expenses. */
export function expensesSearch(search: Record<string, unknown>): ExpensesSearch {
  return {
    ...(search.tab === "claims" ? { tab: "claims" } : {}),
    ...(search.view === "all" ? { view: "all" } : {}),
    ...(typeof search.after === "string" && search.after ? { after: search.after } : {}),
  };
}
