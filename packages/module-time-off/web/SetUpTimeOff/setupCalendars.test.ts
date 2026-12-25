import { expect, it } from "vitest";

import { mostUsedCalendar, timeOffChoiceOf } from "./setupCalendars";

it("starts people without a location on the calendar most locations use", () => {
  expect(mostUsedCalendar(["GB-ENG", "DE-BE", "DE-BE"])).toBe("DE-BE");
});

it("starts people on England and Wales while no location has a calendar", () => {
  expect(mostUsedCalendar([])).toBe("GB-ENG");
});

it("sends terms once for each calendar in use", () => {
  const defaults = {
    workingWeek: "MONDAY_TO_FRIDAY_8_HOURS",
    annualLeavePolicyKey: "UK_25_DAYS_PLUS_BANK_HOLIDAYS",
  } as const;
  const locations = [
    { name: "Berlin", calendar: "DE-BE" },
    { name: "London", calendar: "GB-ENG" },
    { name: "Berlin Mitte", calendar: "DE-BE" },
  ];

  expect(timeOffChoiceOf(locations, "DE-BE", defaults)).toEqual({
    terms: [
      { bankHolidayCalendar: "DE-BE", ...defaults },
      { bankHolidayCalendar: "GB-ENG", ...defaults },
    ],
    locationTerms: [
      { locationName: "Berlin", bankHolidayCalendar: "DE-BE" },
      { locationName: "London", bankHolidayCalendar: "GB-ENG" },
      { locationName: "Berlin Mitte", bankHolidayCalendar: "DE-BE" },
    ],
    defaultBankHolidayCalendar: "DE-BE",
  });
});
