import { expect, it } from "vitest";

import { nextTabCounts, tabCountOf, viewerNarrowedList } from "./tabRows";

const unnarrowed = {
  search: undefined,
  viewerFilter: [],
  view: "all",
  filterFreeView: "all",
};
const nobody = { chipFilters: [] };

it("lets an empty tab hide while the viewer has not narrowed the list", () => {
  expect(viewerNarrowedList(unnarrowed, nobody)).toBe(false);
});

it("lets an empty tab hide on a list that has no views", () => {
  expect(viewerNarrowedList({ ...unnarrowed, view: null, filterFreeView: undefined }, nobody)).toBe(
    false,
  );
});

it.each([
  ["a search", { ...unnarrowed, search: "dell" }, nobody],
  ["a viewer filter", { ...unnarrowed, viewerFilter: [{}] }, nobody],
  ["a chip", unnarrowed, { chipFilters: [{}] }],
  ["another view", { ...unnarrowed, view: "overdue" }, nobody],
] as const)("keeps an empty tab while %s narrowed the list", (_name, list, viewer) => {
  expect(viewerNarrowedList(list, viewer)).toBe(true);
});

it("keeps the same counts when a tab reports the same rows and more flag", () => {
  const counts = { bookings: { rows: 5, more: true } };

  expect(nextTabCounts(counts, "bookings", { rows: 5, more: true })).toBe(counts);
});

it("adds a tab's first count even when it reports no rows", () => {
  const counts = {};

  const updated = nextTabCounts(counts, "bookings", { rows: 0, more: false });

  expect(updated).not.toBe(counts);
  expect(updated).toEqual({ bookings: { rows: 0, more: false } });
});

it("replaces an empty tab's count when it asks to stay visible", () => {
  const counts = { bookings: { rows: 0, more: false } };
  const visible = { ...counts.bookings, keepVisible: true };

  const updated = nextTabCounts(counts, "bookings", visible);

  expect(updated).toEqual({ bookings: visible });
  expect(updated).not.toBe(counts);
});

it.each([
  { rows: 6, more: true },
  { rows: 5, more: false },
])("replaces a tab's count when it reports $rows rows and more is $more", (count) => {
  const counts = { bookings: { rows: 5, more: true }, history: { rows: 2, more: false } };

  const updated = nextTabCounts(counts, "bookings", count);

  expect(updated).not.toBe(counts);
  expect(updated).toEqual({ bookings: count, history: counts.history });
  expect(counts.bookings).toEqual({ rows: 5, more: true });
});

it("uses a known total instead of the first page's rows", () => {
  expect(tabCountOf(120, 50, true)).toEqual({ rows: 120, more: false });
});

it("keeps a known total when a later page reports no rows", () => {
  expect(tabCountOf(120, undefined, true)).toEqual({ rows: 120, more: false });
});

it("falls back to rows and more when the total is null", () => {
  expect(tabCountOf(null, 50, true)).toEqual({ rows: 50, more: true });
});

it("reports no count while paging a list without rows or total", () => {
  expect(tabCountOf(undefined, undefined, true)).toBeUndefined();
});

it("reports the first page's rows and more flag when there is no total", () => {
  expect(tabCountOf(undefined, 50, true)).toEqual({ rows: 50, more: true });
});
