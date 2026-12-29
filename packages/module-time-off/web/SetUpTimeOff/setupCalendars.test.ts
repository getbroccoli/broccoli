import { expect, it } from "vitest";

import { defaultCalendarOf, mostUsedCalendar, timeOffChoiceOf } from "./setupCalendars";

it("starts people without a location on the calendar most people use", () => {
  const locations = [
    { calendar: "GB-ENG", peopleCount: 9 },
    { calendar: "DE-BE", peopleCount: 3 },
    { calendar: "DE-BE", peopleCount: 4 },
  ];

  expect(mostUsedCalendar(locations)).toBe("GB-ENG");
});

it("prefers England and Wales over a calendar as many people use", () => {
  const locations = ["DE-BE", "GB-ENG", "DE-BY"].map((calendar) => ({ calendar, peopleCount: 2 }));

  expect(mostUsedCalendar(locations)).toBe("GB-ENG");
});

it("starts people on England and Wales while no location has a calendar", () => {
  expect(mostUsedCalendar([])).toBe("GB-ENG");
});

it.each([
  { peopleWithoutLocation: 1, calendar: "DE-BY" },
  { peopleWithoutLocation: 0, calendar: "GB-ENG" },
])(
  "starts new people on $calendar with $peopleWithoutLocation people left without a location",
  ({ peopleWithoutLocation, calendar }) => {
    const locations = [{ calendar: "GB-ENG", peopleCount: 9 }];

    expect(defaultCalendarOf("DE-BY", locations, peopleWithoutLocation)).toBe(calendar);
  },
);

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
