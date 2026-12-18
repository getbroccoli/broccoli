/** The Expenses settings search: Options, Mileage rates, or Categories when the tab is absent. */
export type ExpensesSettingsSearch = { tab?: "options" | "mileage" };

/** Reads the Expenses settings search; anything else shows Categories. */
export function expensesSettingsSearch(search: Record<string, unknown>): ExpensesSettingsSearch {
  if (search.tab === "options" || search.tab === "mileage") return { tab: search.tab };
  return {};
}
