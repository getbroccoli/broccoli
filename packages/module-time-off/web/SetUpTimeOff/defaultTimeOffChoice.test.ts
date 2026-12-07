import { expect, it } from "vitest";

import { defaultTimeOffChoice } from "./defaultTimeOffChoice";

it("gives a company without locations England and Wales on the first policy and week", () => {
  expect(defaultTimeOffChoice()).toEqual({
    terms: [
      {
        bankHolidayCalendar: "ENGLAND_AND_WALES",
        workingWeek: "MONDAY_TO_FRIDAY_7_5_HOURS",
        annualLeavePolicyKey: "UK_20_DAYS_PLUS_BANK_HOLIDAYS",
      },
    ],
    locationTerms: [],
    defaultBankHolidayCalendar: "ENGLAND_AND_WALES",
  });
});
