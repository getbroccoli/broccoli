/** The Expenses settings search: Mileage rates, or Categories when the tab is absent. */
export type ExpensesSettingsSearch = { tab?: "mileage" };

/** Reads the Expenses settings search; anything else shows Categories. */
export function expensesSettingsSearch(search: Record<string, unknown>): ExpensesSettingsSearch {
  return search.tab === "mileage" ? { tab: "mileage" } : {};
}
