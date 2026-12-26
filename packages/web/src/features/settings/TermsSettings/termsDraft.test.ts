import { expect, it } from "vitest";
import { nextLeaveYear } from "@getbroccoli/web-sdk/terms";

import { longDate, peopleText, weekChangeBox } from "./termsDraft";

const ENGLAND_AND_WALES = {
  bankHolidayCalendar: "GB-ENG",
  bankHolidayCalendarName: "England and Wales",
};
const BERLIN = { bankHolidayCalendar: "DE-BE", bankHolidayCalendarName: "Germany – Berlin" };
const fullWeek = {
  mondayMinutes: 450,
  tuesdayMinutes: 450,
  wednesdayMinutes: 450,
  thursdayMinutes: 450,
  fridayMinutes: 450,
  saturdayMinutes: 0,
  sundayMinutes: 0,
};

it("summarises a new working week and when it starts", () => {
  const nextWeek = {
    mondayMinutes: 480,
    tuesdayMinutes: 480,
    wednesdayMinutes: 480,
    thursdayMinutes: 480,
    fridayMinutes: 0,
    saturdayMinutes: 0,
    sundayMinutes: 0,
    ...ENGLAND_AND_WALES,
  };

  expect(weekChangeBox(nextWeek, "2026-12-01", [])).toEqual({
    title: "Working week: Mon–Thu, 8 hours, England and Wales bank holidays",
    detail: "From 1 Dec 2026.",
  });
  expect(
    weekChangeBox(nextWeek, "2026-12-01", [
      { startDate: "2026-01-01", ...ENGLAND_AND_WALES },
      { startDate: "2027-01-01", ...BERLIN },
    ]).title,
  ).toBe("Working week: Mon–Thu, 8 hours");
});

it("names the public holidays a new week moves to", () => {
  const nextWeek = { ...fullWeek, ...BERLIN };

  expect(
    weekChangeBox(nextWeek, "2026-12-01", [{ startDate: "2026-01-01", ...ENGLAND_AND_WALES }])
      .title,
  ).toBe("Working week: Mon–Fri, 7.5 hours, Germany – Berlin public holidays");
});

it("compares the public holidays with the version it replaces from the same day", () => {
  const nextWeek = { ...fullWeek, ...ENGLAND_AND_WALES };

  expect(
    weekChangeBox(nextWeek, "2026-12-01", [
      { startDate: "2026-01-01", endDate: "2026-11-30", ...ENGLAND_AND_WALES },
      { startDate: "2026-12-01", ...BERLIN },
    ]).title,
  ).toBe("Working week: Mon–Fri, 7.5 hours, England and Wales bank holidays");
});

it.each([
  { count: 6, text: "the 6 people" },
  { count: 1, text: "the 1 person" },
  { count: 0, text: "the 0 people" },
  { count: null, text: "the people" },
])("describes the people reached as $text", ({ count, text }) => {
  expect(peopleText(count)).toBe(text);
});

it("keeps the year padded when moving to the next January", () => {
  expect(nextLeaveYear("0001-01-01")).toBe("0002-01-01");
});

it("displays year 0001 as supplied", () => {
  expect(longDate("0001-01-01")).toBe("1 January 1");
});
