/** Management › Expenses: claims by default, or the expenses tab; claims open on To pay. */
export type ManagementSearch = {
  tab?: "expenses";
  view?: "all" | "paid";
  /** Employee ids, comma-separated. Empty with `noEmployee` matches nobody. */
  employee?: string;
  excludeEmployee?: string;
  noEmployee?: "1";
  from?: string;
  to?: string;
  labels?: string;
  excludeLabels?: string;
  unlabelled?: "1";
  labelled?: "1";
  /** Submitted is never null, so this matches no claims. */
  noDate?: "1";
  /** Every claim has a submitted day. The chip stays; the query adds no condition. */
  hasDate?: "1";
  /** Every claim has an employee. The chip stays; the query adds no condition. */
  hasEmployee?: "1";
  /** The cursor the shown page starts after; a changed filter, view or tab drops it. */
  after?: string;
};

/** The parts of the address that narrow the claims. */
export type ClaimFilterSearch = Omit<ManagementSearch, "tab" | "view" | "after">;

/** True when the address is narrowing the claims, so an empty table is the filter's doing. */
export function claimsAreFiltered(search: ManagementSearch): boolean {
  return Object.keys(claimFiltersOf(search)).length > 0;
}

/** The filters in the address, without the tab, the claims view or the page. */
export function claimFiltersOf(search: ManagementSearch): ClaimFilterSearch {
  return {
    ...(search.employee ? { employee: search.employee } : {}),
    ...(search.excludeEmployee ? { excludeEmployee: search.excludeEmployee } : {}),
    ...(search.noEmployee ? { noEmployee: search.noEmployee } : {}),
    ...(search.from ? { from: search.from } : {}),
    ...(search.to ? { to: search.to } : {}),
    ...(search.labels ? { labels: search.labels } : {}),
    ...(search.excludeLabels ? { excludeLabels: search.excludeLabels } : {}),
    ...(search.unlabelled ? { unlabelled: search.unlabelled } : {}),
    ...(search.labelled ? { labelled: search.labelled } : {}),
    ...(search.noDate ? { noDate: search.noDate } : {}),
    ...(search.hasDate ? { hasDate: search.hasDate } : {}),
    ...(search.hasEmployee ? { hasEmployee: search.hasEmployee } : {}),
  };
}

/** Reads the page's search. Anything it does not understand is left out. */
export function managementSearch(search: Record<string, unknown>): ManagementSearch {
  const employee = idList(search.employee);
  const excludeEmployee = idList(search.excludeEmployee);
  const labels = idList(search.labels);
  const excludeLabels = idList(search.excludeLabels);
  const from = day(search.from);
  const to = day(search.to);
  return {
    ...(search.tab === "expenses" ? { tab: "expenses" } : {}),
    ...(search.view === "all" || search.view === "paid" ? { view: search.view } : {}),
    ...(employee ? { employee } : {}),
    ...(excludeEmployee ? { excludeEmployee } : {}),
    ...(search.noEmployee === "1" ? { noEmployee: "1" } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(labels ? { labels } : {}),
    ...(excludeLabels ? { excludeLabels } : {}),
    ...(search.unlabelled === "1" ? { unlabelled: "1" } : {}),
    ...(search.labelled === "1" ? { labelled: "1" } : {}),
    ...(search.noDate === "1" ? { noDate: "1" } : {}),
    ...(search.hasDate === "1" ? { hasDate: "1" } : {}),
    ...(search.hasEmployee === "1" ? { hasEmployee: "1" } : {}),
    ...(typeof search.after === "string" && search.after ? { after: search.after } : {}),
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function idList(value: unknown): string | undefined {
  if (typeof value !== "string" || value === "") return undefined;
  const ids = value.split(",").filter((id) => UUID.test(id));
  return ids.length > 0 ? ids.join(",") : undefined;
}

function day(value: unknown): string | undefined {
  if (typeof value !== "string" || !isCalendarDay(value)) return undefined;
  return value;
}

function isCalendarDay(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const dayOfMonth = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, dayOfMonth));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === dayOfMonth
  );
}
