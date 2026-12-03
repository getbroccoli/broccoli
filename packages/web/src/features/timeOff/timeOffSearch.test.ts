import { afterEach, expect, it, vi } from "vitest";

import { timeOffSearch } from "./timeOffSearch";

afterEach(() => vi.useRealTimers());

it("keeps a valid month", () => {
  expect(timeOffSearch({ month: "2025-11" })).toEqual({ month: "2025-11" });
});

it.each(["", "2025-13"])("uses the current company month for %j", (month) => {
  vi.useFakeTimers();
  // Already July in London.
  vi.setSystemTime(new Date("2026-06-30T23:30:00Z"));

  expect(timeOffSearch({ month })).toEqual({ month: "2026-07" });
});

it("keeps the person to book time off for", () => {
  expect(timeOffSearch({ month: "2025-11", book: "person-7" })).toEqual({
    month: "2025-11",
    book: "person-7",
  });
});

it("drops a non-string employee id from book", () => {
  expect(timeOffSearch({ month: "2025-11", book: 7 })).toEqual({ month: "2025-11" });
});
