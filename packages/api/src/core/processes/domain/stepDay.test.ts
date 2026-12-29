import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import { expect, test } from "vitest";

import { dateOfStepDay, type StepDayAnchors } from "./stepDay";

const day = (text: string) => parseCalendarDate(text)!;
const ANCHORS: StepDayAnchors = {
  today: day("2027-03-10"),
  startDay: day("2027-03-01"),
  recordDates: { startDate: day("2027-03-08"), lastDay: null },
  isWorkingDay: null,
};

test.for([
  { from: undefined, date: "2027-03-03" },
  { from: "process_start" as const, date: "2027-03-03" },
  { from: "step_start" as const, date: "2027-03-12" },
  { from: { recordDate: "startDate" }, date: "2027-03-10" },
  { from: { recordDate: "lastDay" }, date: null },
])("two days from $from fall on $date", ({ from, date }) => {
  expect(dateOfStepDay({ amount: 2, unit: "calendar_days", from }, ANCHORS)).toBe(date);
});
