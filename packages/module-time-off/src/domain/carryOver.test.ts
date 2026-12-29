import { describe, expect, it } from "vitest";

import { calendarDate } from "#test/support";

import { carriedInto, carryOverLines, useByDateAfter } from "./carryOver";

describe("carriedInto", () => {
  it.each([
    { remaining: 3, maxDays: 5, carried: 3 },
    { remaining: 7.5, maxDays: 5, carried: 5 },
    { remaining: 7.5, maxDays: null, carried: 7.5 },
    { remaining: 7.5, maxDays: 0, carried: 0 },
    { remaining: -2, maxDays: 5, carried: 0 },
  ])("carries $carried of $remaining days with a limit of $maxDays", (example) => {
    const { remaining, maxDays, carried } = example;
    expect(carriedInto({ remaining, lapsed: 0, maxDays })).toBe(carried);
  });

  it("takes off days that lapsed on the old year's last day before the limit", () => {
    expect(carriedInto({ remaining: 7.5, lapsed: 4, maxDays: 5 })).toBe(3.5);
  });
});

describe("useByDateAfter", () => {
  it.each([
    { yearEnd: "2026-12-31", useBy: { month: 3, day: 31 }, date: "2027-03-31" },
    { yearEnd: "2027-03-31", useBy: { month: 3, day: 31 }, date: "2028-03-31" },
    { yearEnd: "2027-03-31", useBy: { month: 6, day: 30 }, date: "2027-06-30" },
    { yearEnd: "2026-06-14", useBy: { month: 1, day: 1 }, date: "2027-01-01" },
  ] as const)("is $date for a year ending on $yearEnd", ({ yearEnd, useBy, date }) => {
    expect(useByDateAfter(useBy, calendarDate(yearEnd))).toBe(date);
  });
});

describe("carryOverLines", () => {
  const carried = {
    leaveYear: { start: calendarDate("2027-01-01"), end: calendarDate("2027-12-31") },
    days: 5.5,
    expiresOn: calendarDate("2027-03-31"),
    usedFrom: calendarDate("2027-01-01"),
    booked: [
      { firstDate: calendarDate("2027-02-10"), amount: "-1.000000" },
      { firstDate: calendarDate("2027-02-11"), amount: "-1.000000" },
      { firstDate: calendarDate("2027-04-01"), amount: "-1.000000" },
    ],
  };

  it("expires nothing on the last day to use them", () => {
    expect(amountsOf({ ...carried, today: calendarDate("2027-03-31") })).toEqual([
      ["carried_over", "5.5"],
    ]);
  });

  it("expires what leave up to that day did not use, the day after", () => {
    expect(carryOverLines({ ...carried, today: calendarDate("2027-04-01") })).toEqual([
      expect.objectContaining({ kind: "carried_over", amount: "5.5", firstDate: "2027-01-01" }),
      expect.objectContaining({
        kind: "carry_over_expired",
        amount: "-3.5",
        firstDate: "2027-04-01",
      }),
    ]);
  });

  it("counts only leave from the opening balance's date", () => {
    expect(
      amountsOf({
        ...carried,
        usedFrom: calendarDate("2027-02-11"),
        today: calendarDate("2027-04-01"),
      }),
    ).toEqual([
      ["carried_over", "5.5"],
      ["carry_over_expired", "-4.5"],
    ]);
  });

  it("never expires more than was carried, or less than nothing", () => {
    expect(amountsOf({ ...carried, days: 1, today: calendarDate("2027-04-01") })).toEqual([
      ["carried_over", "1"],
    ]);
  });

  it.each([
    { reason: "without a date", expiresOn: null },
    { reason: "on the leave year's last day", expiresOn: calendarDate("2027-12-31") },
  ])("expires nothing $reason", ({ expiresOn }) => {
    expect(amountsOf({ ...carried, expiresOn, today: calendarDate("2027-12-31") })).toEqual([
      ["carried_over", "5.5"],
    ]);
  });
});

function amountsOf(input: Parameters<typeof carryOverLines>[0]) {
  return carryOverLines(input).flatMap(({ kind, amount }) =>
    amount === "0" ? [] : [[kind, amount]],
  );
}
