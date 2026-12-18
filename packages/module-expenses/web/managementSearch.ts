/** Management › Expenses: claims by default, or the expenses tab; claims open on To pay. */
export type ManagementSearch = { tab?: "expenses"; view?: "all" | "paid" };

/** Reads the page's search; anything else is Claims, To pay. */
export function managementSearch(search: Record<string, unknown>): ManagementSearch {
  return {
    ...(search.tab === "expenses" ? { tab: "expenses" } : {}),
    ...(search.view === "all" || search.view === "paid" ? { view: search.view } : {}),
  };
}
