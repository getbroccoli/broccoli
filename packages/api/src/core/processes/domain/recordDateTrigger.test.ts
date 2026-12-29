import type { CalendarDate } from "@getbroccoli/sdk/dates";
import { expect, it } from "vitest";

import { dueTriggerDate } from "./recordDateTrigger";

const trigger = {
  kind: "on_record_date",
  recordType: "employee",
  dateField: "startDate",
  offset: { amount: -5, unit: "business_days" },
  maxDaysLate: 7,
} as const;
const MONDAY_START = "2027-03-15" as CalendarDate;
const TURNED_ON = "2027-01-01" as CalendarDate;

it("counts the person's own working days back from the date", () => {
  const isWorkingDay = (date: CalendarDate) =>
    !["2027-03-13", "2027-03-14", "2027-03-10"].includes(date);

  const due = (today: string) =>
    dueTriggerDate(
      trigger,
      MONDAY_START,
      { today: today as CalendarDate, turnedOnDay: TURNED_ON },
      isWorkingDay,
    );

  expect(due("2027-03-06")).toBeNull();
  expect(due("2027-03-07")).toBe("2027-03-07");
});
