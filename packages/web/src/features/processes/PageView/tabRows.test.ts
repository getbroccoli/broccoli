import { expect, it } from "vitest";

import { nextTabCounts } from "./tabRows";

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
