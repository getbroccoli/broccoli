import { expect, it } from "vitest";
import { nextLeaveYear } from "@getbroccoli/web-sdk/terms";

import { longDate, peopleText, weekChangeBox } from "./termsDraft";

it("summarises a new working week and when it starts", () => {
  const nextWeek = {
    mondayMinutes: 480,
    tuesdayMinutes: 480,
    wednesdayMinutes: 480,
    thursdayMinutes: 480,
    fridayMinutes: 0,
    saturdayMinutes: 0,
    sundayMinutes: 0,
  };

  expect(weekChangeBox(nextWeek, "2026-12-01")).toEqual({
    title: "Working week: Mon–Thu, 8 hours",
    detail: "From 1 Dec 2026.",
  });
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
