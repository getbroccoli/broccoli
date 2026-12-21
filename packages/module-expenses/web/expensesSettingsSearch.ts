/** The Expenses settings search: Options, Mileage rates, Per diem rates, or Categories when the tab is absent. */
export type ExpensesSettingsSearch = { tab?: "options" | "mileage" | "perDiem" };

/** Reads the Expenses settings search; anything else shows Categories. */
export function expensesSettingsSearch(search: Record<string, unknown>): ExpensesSettingsSearch {
  if (search.tab === "options" || search.tab === "mileage" || search.tab === "perDiem") {
    return { tab: search.tab };
  }
  return {};
}
