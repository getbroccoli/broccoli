import { expect, it } from "vitest";

import {
  addDays,
  addWorkingDays,
  type CalendarDate,
  coversDate,
  formatDay,
  parseCalendarDate,
  parseDateColumn,
} from ".";

it("returns a real date unchanged", () => {
  expect(parseCalendarDate("2026-02-28")).toBe("2026-02-28");
});

it("accepts 29 February in a leap year", () => {
  expect(parseCalendarDate("2024-02-29")).toBe("2024-02-29");
});

it("refuses 29 February in other years", () => {
  expect(parseCalendarDate("2025-02-29")).toBeUndefined();
});

it("refuses a day that does not exist", () => {
  expect(parseCalendarDate("2026-04-31")).toBeUndefined();
});

it("refuses month 13", () => {
  expect(parseCalendarDate("2026-13-01")).toBeUndefined();
});

it("refuses single-digit months and days", () => {
  expect(parseCalendarDate("2026-1-1")).toBeUndefined();
});

it("refuses a date with a time", () => {
  expect(parseCalendarDate("2026-02-28T00:00:00Z")).toBeUndefined();
});

it.each([
  ["dayFirst", "2026-03-02"],
  ["monthFirst", "2026-02-03"],
] as const)("reads 02.03.2026 in %s order", (order, expected) => {
  expect(parseCalendarDate("02.03.2026", order)).toBe(expected);
});

it("refuses a numeric date without an order", () => {
  expect(parseCalendarDate("02/03/2026")).toBeUndefined();
});

it("refuses a numeric date that does not exist in its order", () => {
  expect(parseCalendarDate("31/02/2026", "dayFirst")).toBeUndefined();
});

it("adds days across a month end", () => {
  expect(addDays(parseCalendarDate("2026-04-30")!, 1)).toBe("2026-05-01");
});

it("adds days across a year end", () => {
  expect(addDays(parseCalendarDate("2026-12-31")!, 1)).toBe("2027-01-01");
});

it("subtracts a day onto leap day", () => {
  expect(addDays(parseCalendarDate("2028-03-01")!, -1)).toBe("2028-02-29");
});

it("moves backwards for a negative offset", () => {
  expect(addDays(parseCalendarDate("2026-10-13")!, -30)).toBe("2026-09-13");
});

it("reads ISO dates without inferring an order", () => {
  expect(parseDateColumn(["2026-01-02", "2024-02-29"])).toEqual(["2026-01-02", "2024-02-29"]);
});

it.each(["/", ".", "-"])("reads the whole column as day-first with %s separators", (separator) => {
  expect(
    parseDateColumn([`02${separator}03${separator}2026`, `14${separator}01${separator}2026`]),
  ).toEqual(["2026-03-02", "2026-01-14"]);
});

it.each(["/", ".", "-"])(
  "reads the whole column as month-first with %s separators",
  (separator) => {
    expect(
      parseDateColumn([`02${separator}03${separator}2026`, `01${separator}14${separator}2026`]),
    ).toEqual(["2026-02-03", "2026-01-14"]);
  },
);

it("leaves an ambiguous column empty", () => {
  expect(parseDateColumn(["02/03/2026", "04/05/2026"])).toEqual([null, null]);
});

it("ignores impossible dates when inferring the column's date order", () => {
  expect(parseDateColumn(["14/01/2026", "02/99/2026"])).toEqual(["2026-01-14", null]);
});

it("leaves a cell that is not a date empty", () => {
  expect(parseDateColumn(["14/01/2026", "not a date", "31/02/2026", ""])).toEqual([
    "2026-01-14",
    null,
    null,
    null,
  ]);
});

it("covers inclusive boundaries and treats null boundaries as open", () => {
  const range = {
    startDate: "2026-09-01" as CalendarDate,
    endDate: "2026-09-30" as CalendarDate,
  };
  expect(coversDate(range, "2026-08-31" as CalendarDate)).toBe(false);
  expect(coversDate(range, "2026-09-01" as CalendarDate)).toBe(true);
  expect(coversDate(range, "2026-09-30" as CalendarDate)).toBe(true);
  expect(coversDate(range, "2026-10-01" as CalendarDate)).toBe(false);
  expect(coversDate({ startDate: null, endDate: null }, "2026-09-01" as CalendarDate)).toBe(true);
});

it("should leave 0000-01-01 unchanged when adding zero days", () => {
  // Arrange
  const date = parseCalendarDate("0000-01-01")!;

  // Act
  const result = addDays(date, 0);

  // Assert
  expect(result).toBe(date);
});

it("finds no working day when none comes within the search", () => {
  expect(addWorkingDays("2026-01-01" as CalendarDate, 1, () => false, 10)).toBeNull();
});

it("names the year only for a day of another year", () => {
  const today = "2027-01-04" as CalendarDate;

  expect(formatDay("2027-01-03" as CalendarDate, today)).toBe("Sun 3 Jan");
  expect(formatDay("2026-12-16" as CalendarDate, today)).toBe("16 Dec 2026");
});
