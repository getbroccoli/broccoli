import { expect, test } from "vitest";

import { holidaysInMonth } from "./holidaysInMonth";

const works = (date: string) => ({ date, kind: "WORKING_DAY" as const, bankHolidayName: null });
const off = (date: string) => ({ date, kind: "NOT_A_WORKING_DAY" as const, bankHolidayName: null });
const holiday = (date: string, bankHolidayName: string) => ({
  date,
  kind: "BANK_HOLIDAY" as const,
  bankHolidayName,
});

test("lists a holiday nobody works through once, oldest first", () => {
  expect(
    holidaysInMonth([
      [holiday("2026-12-25", "Christmas Day"), holiday("2026-12-28", "Boxing Day")],
      [holiday("2026-12-25", "Christmas Day"), off("2026-12-28")],
    ]),
  ).toEqual([
    { date: "2026-12-25", name: "Christmas Day", people: 2, everyone: true },
    { date: "2026-12-28", name: "Boxing Day", people: 1, everyone: true },
  ]);
});

test("counts the people a holiday is for when others work that day", () => {
  expect(
    holidaysInMonth([[holiday("2026-11-30", "St Andrew’s Day")], [works("2026-11-30")]]),
  ).toEqual([{ date: "2026-11-30", name: "St Andrew’s Day", people: 1, everyone: false }]);
});

test("keeps two countries' names for the same date apart", () => {
  expect(
    holidaysInMonth([[holiday("2026-12-26", "Boxing Day")], [holiday("2026-12-26", "Second Day")]]),
  ).toEqual([
    { date: "2026-12-26", name: "Boxing Day", people: 1, everyone: false },
    { date: "2026-12-26", name: "Second Day", people: 1, everyone: false },
  ]);
});
