/** The Expenses settings search: Categories, Mileage rates, Per diem rates, Exports, or Options when the tab is absent. */
export type ExpensesSettingsSearch = { tab?: "categories" | "mileage" | "perDiem" | "exports" };

/** Reads the Expenses settings search; anything else shows Options. */
export function expensesSettingsSearch(search: Record<string, unknown>): ExpensesSettingsSearch {
  if (
    search.tab === "categories" ||
    search.tab === "mileage" ||
    search.tab === "perDiem" ||
    search.tab === "exports"
  ) {
    return { tab: search.tab };
  }
  return {};
}
