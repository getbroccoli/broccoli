import { expect, it } from "vitest";

import { shortDate, splitVersions, versionBefore, weekSummary } from "./termsText";
import { nextLeaveYear } from "./weekDraft";

it("summarises consecutive working days with equal hours as a run", () => {
  expect(weekSummary(week)).toBe("Mon–Fri, 7.5 hours");
});

it("lists working days that are not a run", () => {
  expect(weekSummary({ ...week, tuesdayMinutes: 0, thursdayMinutes: 0 })).toBe(
    "Mon, Wed, Fri, 7.5 hours",
  );
});

it("summarises unequal hours with the weekly total", () => {
  expect(weekSummary({ ...week, mondayMinutes: 480, fridayMinutes: 420 })).toBe(
    "Mon–Fri, 37.5 hours a week",
  );
});

it("shows no working days for an empty week", () => {
  expect(
    weekSummary({
      mondayMinutes: 0,
      tuesdayMinutes: 0,
      wednesdayMinutes: 0,
      thursdayMinutes: 0,
      fridayMinutes: 0,
      saturdayMinutes: 0,
      sundayMinutes: 0,
    }),
  ).toBe("No working days");
});

it("drops the trailing decimal from whole hours", () => {
  expect(
    weekSummary({
      ...week,
      mondayMinutes: 480,
      tuesdayMinutes: 480,
      wednesdayMinutes: 480,
      thursdayMinutes: 480,
      fridayMinutes: 480,
    }),
  ).toBe("Mon–Fri, 8 hours");
});

it("has no current or planned version when there are no versions", () => {
  const result = splitVersions([], "2030-06-01");

  expect(result).toEqual({ current: null, planned: [] });
});

it("treats a first version with no start date as current", () => {
  const current = { id: "current", startDate: null };
  const planned = { id: "planned", startDate: "2030-07-01" };

  const result = splitVersions([current, planned], "2030-06-01");

  expect(result).toEqual({ current, planned: [planned] });
});

it("treats a version starting today as current and the rest as planned", () => {
  const current = { id: "current", startDate: "2030-06-01" };
  const planned = [
    { id: "next", startDate: "2030-07-01" },
    { id: "later", startDate: "2030-08-01" },
  ];

  const result = splitVersions([current, ...planned], "2030-06-01");

  expect(result).toEqual({ current, planned });
});

it("leaves out a version that ended before today", () => {
  const ended = { id: "ended", startDate: null, endDate: "2030-05-31" };
  const current = { id: "current", startDate: "2030-06-01", endDate: null };

  const result = splitVersions([ended, current], "2030-06-01");

  expect(result).toEqual({ current, planned: [] });
});

it("has no current version when every version starts after today", () => {
  const planned = [
    { id: "next", startDate: "2030-06-02" },
    { id: "later", startDate: "2030-07-01" },
  ];

  const result = splitVersions(planned, "2030-06-01");

  expect(result).toEqual({ current: null, planned });
});

it("finds the earlier planned version that cancelling January would extend", () => {
  const first = { startDate: null, endDate: "2026-11-30" };
  const december = { startDate: "2026-12-01", endDate: "2026-12-31" };
  const january = { startDate: "2027-01-01", endDate: null };

  expect(versionBefore([first, december, january], "2027-01-01")).toBe(december);
});

it("finds the original version that cancelling December would extend", () => {
  const first = { startDate: null, endDate: "2026-11-30" };
  const december = { startDate: "2026-12-01", endDate: "2026-12-31" };
  const january = { startDate: "2027-01-01", endDate: null };

  expect(versionBefore([first, december, january], "2026-12-01")).toBe(first);
});

it("has no predecessor when cancelling the first offered version", () => {
  const first = { startDate: "2026-01-01", endDate: null };

  expect(versionBefore([first], "2026-01-01")).toBeNull();
});

it("displays the supplied first-century year", () => {
  expect(shortDate("0001-01-01")).toBe("1 Jan 1");
});

it("displays the next leave year for an employee starting in year 9999", () => {
  const nextYear = nextLeaveYear("9999-01-01");

  expect(nextYear).toBe("10000-01-01");
  expect(shortDate(nextYear)).toBe("1 Jan 10000");
});

const week = {
  mondayMinutes: 450,
  tuesdayMinutes: 450,
  wednesdayMinutes: 450,
  thursdayMinutes: 450,
  fridayMinutes: 450,
  saturdayMinutes: 0,
  sundayMinutes: 0,
};
