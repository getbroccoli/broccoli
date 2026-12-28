import { expect, test } from "vitest";

import { holidaysInMonth, type PersonDays } from "./holidaysInMonth";

const works = (date: string) => ({ date, kind: "WORKING_DAY" as const, bankHolidayName: null });
const off = (date: string) => ({ date, kind: "NOT_A_WORKING_DAY" as const, bankHolidayName: null });
const holiday = (date: string, bankHolidayName: string) => ({
  date,
  kind: "BANK_HOLIDAY" as const,
  bankHolidayName,
});

const person = (firstName: string, ...days: PersonDays["whosOut"]["days"]) => ({
  firstName,
  lastName: "Field",
  whosOut: { days },
});

test("lists a holiday nobody works through once, oldest first", () => {
  const ana = person(
    "Ana",
    holiday("2026-12-25", "Christmas Day"),
    holiday("2026-12-28", "Boxing Day"),
  );
  const ben = person("Ben", holiday("2026-12-25", "Christmas Day"), off("2026-12-28"));

  expect(holidaysInMonth([ana, ben])).toEqual([
    {
      date: "2026-12-25",
      name: "Christmas Day",
      people: ["Ana Field", "Ben Field"],
      everyone: true,
    },
    { date: "2026-12-28", name: "Boxing Day", people: ["Ana Field"], everyone: true },
  ]);
});

test("names the people a holiday is for when others work that day", () => {
  const ana = person("Ana", holiday("2026-11-30", "St Andrew’s Day"));
  const ben = person("Ben", works("2026-11-30"));

  expect(holidaysInMonth([ana, ben])).toEqual([
    { date: "2026-11-30", name: "St Andrew’s Day", people: ["Ana Field"], everyone: false },
  ]);
});

test("keeps two countries' names for the same date apart", () => {
  const ana = person("Ana", holiday("2026-12-26", "Boxing Day"));
  const ben = person("Ben", holiday("2026-12-26", "Second Day"));

  expect(holidaysInMonth([ana, ben])).toEqual([
    { date: "2026-12-26", name: "Boxing Day", people: ["Ana Field"], everyone: false },
    { date: "2026-12-26", name: "Second Day", people: ["Ben Field"], everyone: false },
  ]);
});
