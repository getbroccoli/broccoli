import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import { expect, it } from "vitest";

import { startDaysMarked } from "./startDaysMarked";

const day = (value: string) => parseCalendarDate(value)!;

it("marks the starts on each day's own month and day, across New Year", () => {
  expect(startDaysMarked(day("2026-12-31"), day("2027-01-01"))).toEqual([
    { date: "2026-12-31", monthDay: "12-31" },
    { date: "2027-01-01", monthDay: "01-01" },
  ]);
});

it("marks a 29 February start on 28 February in a year without one", () => {
  expect(startDaysMarked(day("2026-02-28"), day("2026-03-01"))).toEqual([
    { date: "2026-02-28", monthDay: "02-28" },
    { date: "2026-02-28", monthDay: "02-29" },
    { date: "2026-03-01", monthDay: "03-01" },
  ]);
});

it("marks a 29 February start on its own day in a leap year", () => {
  expect(startDaysMarked(day("2028-02-28"), day("2028-02-29"))).toEqual([
    { date: "2028-02-28", monthDay: "02-28" },
    { date: "2028-02-29", monthDay: "02-29" },
  ]);
});
