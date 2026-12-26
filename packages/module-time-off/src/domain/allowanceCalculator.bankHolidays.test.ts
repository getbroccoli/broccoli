import { expect, it } from "vitest";

import {
  allowanceInputs,
  balanceOf,
  calculatedRowsOf,
  calendarDate,
  onTopPolicy,
} from "#test/support";

import { calculateAllowance } from "./allowanceCalculator";

it("grants eight bank holidays on top of 25 days and still takes each holiday", () => {
  const inputs = allowanceInputs();
  inputs.policies = [onTopPolicy()];

  const lines = calculateAllowance(inputs);

  expect(calculatedRowsOf(lines)).toEqual([
    ["entitlement_grant", "yearly", "25"],
    ["bank_holiday_allowance_grant", null, "8"],
    ["bank_holiday_taken", "2026-01-01", "-1"],
    ["bank_holiday_taken", "2026-04-03", "-1"],
    ["bank_holiday_taken", "2026-04-06", "-1"],
    ["bank_holiday_taken", "2026-05-04", "-1"],
    ["bank_holiday_taken", "2026-05-25", "-1"],
    ["bank_holiday_taken", "2026-08-31", "-1"],
    ["bank_holiday_taken", "2026-12-25", "-1"],
    ["bank_holiday_taken", "2026-12-28", "-1"],
    ["rounding_up_to_half_day", null, "0"],
  ]);
  expect(balanceOf(lines)).toEqual("25");
});

it("takes the working week's Scottish bank holidays", () => {
  const inputs = allowanceInputs();
  inputs.workingWeeks = [{ ...inputs.workingWeeks[0]!, bankHolidayCalendar: "GB-SCT" }];

  const lines = calculateAllowance(inputs);

  expect(calculatedRowsOf(lines)).toEqual([
    ["entitlement_grant", "yearly", "28"],
    ["bank_holiday_taken", "2026-01-01", "-1"],
    ["bank_holiday_taken", "2026-01-02", "-1"],
    ["bank_holiday_taken", "2026-04-03", "-1"],
    ["bank_holiday_taken", "2026-05-04", "-1"],
    ["bank_holiday_taken", "2026-05-25", "-1"],
    ["bank_holiday_taken", "2026-08-03", "-1"],
    ["bank_holiday_taken", "2026-11-30", "-1"],
    ["bank_holiday_taken", "2026-12-25", "-1"],
    ["bank_holiday_taken", "2026-12-28", "-1"],
    ["rounding_up_to_half_day", null, "0"],
  ]);
  expect(balanceOf(lines)).toEqual("19");
});

it.each([
  { week: "five days", minutes: [480, 480, 480, 480, 480, 0, 0] as const, days: "25" },
  { week: "Monday to Thursday", minutes: [480, 480, 480, 480, 0, 0, 0] as const, days: "20" },
])("adds and takes no holidays on top of a Berlin allowance for $week", ({ minutes, days }) => {
  const inputs = berlinInputs();
  inputs.workingWeeks = [{ ...inputs.workingWeeks[0]!, minutes }];

  const lines = calculateAllowance(inputs);

  expect(calculatedRowsOf(lines)).toEqual([
    ["entitlement_grant", "yearly", days],
    ["rounding_up_to_half_day", null, "0"],
  ]);
});

it("takes Berlin's public holidays from an allowance that includes them", () => {
  const inputs = berlinInputs();
  inputs.policies = allowanceInputs().policies;

  expect(calculatedRowsOf(calculateAllowance(inputs))).toEqual([
    ["entitlement_grant", "yearly", "28"],
    ["bank_holiday_taken", "2026-01-01", "-1"],
    ["bank_holiday_taken", "2026-12-25", "-1"],
    ["rounding_up_to_half_day", null, "0"],
  ]);
});

it("gives a move from London to Berlin on 1 July each country's rule for its part", () => {
  const inputs = berlinInputs();
  inputs.workingWeeks = [
    { ...inputs.workingWeeks[0]!, bankHolidayCalendar: "GB-ENG" },
    { ...inputs.workingWeeks[0]!, startDate: calendarDate("2026-07-01") },
  ];

  const lines = calculateAllowance(inputs);

  expect(lines.filter(({ kind }) => kind === "bank_holiday_taken")).toMatchObject(
    ["2026-01-01", "2026-04-03", "2026-04-06", "2026-05-04", "2026-05-25"].map((date) => ({
      bankHolidayDate: date,
      amount: "-1",
    })),
  );
  // 25 days + 181/365 of the UK's eight = 29 to the half day, less the five taken before July.
  expect(balanceOf(lines)).toEqual("24");
});

/** 25 days plus holidays for a year in Berlin, with two of its holidays. */
function berlinInputs() {
  const inputs = allowanceInputs();
  inputs.policies = [onTopPolicy()];
  inputs.workingWeeks = [{ ...inputs.workingWeeks[0]!, bankHolidayCalendar: "DE-BE" }];
  inputs.bankHolidays = new Map([
    ...inputs.bankHolidays,
    ["DE-BE", ["2026-01-01", "2026-12-25"].map(calendarDate)],
  ]);
  return inputs;
}
