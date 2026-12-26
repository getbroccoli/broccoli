import { expect, it } from "vitest";

import { termsChangeSentence } from "./termsHistoryText";

it("names the one day whose hours changed", () => {
  expect(weekSentence({ ...week, minutes: [450, 450, 450, 480, 450, 0, 0] }, TODAY)).toBe(
    "changed Thu to 8 hours",
  );
});

it("names several days that changed to the same hours", () => {
  expect(weekSentence({ ...week, minutes: [450, 450, 450, 480, 480, 0, 0] }, TODAY)).toBe(
    "changed Thu and Fri to 8 hours",
  );
});

it("names a day that became a day off", () => {
  expect(weekSentence({ ...week, minutes: [450, 450, 450, 450, 0, 0, 0] }, TODAY)).toBe(
    "made Fri a day off",
  );
});

it("names only the bank holidays when nothing else changed", () => {
  expect(weekSentence({ ...week, bankHolidayCalendar: "DE-BE" }, TODAY, "Germany – Berlin")).toBe(
    "changed to Germany – Berlin public holidays",
  );
});

it("names the bank holidays of a change made before calendars had codes", () => {
  expect(weekSentence({ ...week, bankHolidayCalendar: "scotland" }, TODAY)).toBe(
    "changed to Scotland bank holidays",
  );
});

it("gives the whole week when days change to different hours", () => {
  expect(weekSentence({ ...week, minutes: [480, 480, 480, 480, 240, 0, 0] }, TODAY)).toBe(
    "changed the working week to Mon–Fri, 36 hours a week",
  );
});

it("adds the date of a week planned ahead", () => {
  expect(
    weekSentence(
      { ...week, startDate: "2026-12-01", minutes: [450, 450, 450, 480, 450, 0, 0] },
      TODAY,
    ),
  ).toBe("changed Thu to 8 hours from 1 Dec 2026");
});

it("describes a cancelled working week using the cancelled start date", () => {
  expect(
    termsChangeSentence(
      {
        field: "workingWeek",
        oldValue: JSON.stringify({ ...week, startDate: "2026-12-01" }),
        newValue: null,
      },
      TODAY,
    ),
  ).toBe("cancelled the change to the working week from 1 Dec 2026");
});

it("leaves other fields to the generic history wording", () => {
  expect(
    termsChangeSentence({ field: "name", oldValue: "Old terms", newValue: "New terms" }, TODAY),
  ).toBeNull();
});

const TODAY = "2026-11-08";

const week = {
  startDate: TODAY,
  minutes: [450, 450, 450, 450, 450, 0, 0],
  bankHolidayCalendar: "GB-ENG",
};

/** The sentence for changing `week` above to `next`. */
function weekSentence(next: typeof week, madeOn: string, newLabel?: string) {
  return termsChangeSentence(
    {
      field: "workingWeek",
      oldValue: JSON.stringify({ ...week, startDate: null }),
      newValue: JSON.stringify(next),
      newLabel,
    },
    madeOn,
  );
}
