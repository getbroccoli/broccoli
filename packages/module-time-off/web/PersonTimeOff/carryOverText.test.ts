import { expect, it } from "vitest";

import { carryOverSentences } from "./carryOverText";

it("says how many carried-over days are still to use and until when", () => {
  expect(
    carryOverSentences({ carryOverExpiry: { days: 3.5, date: "2027-03-31" }, nextCarryOver: null }),
  ).toEqual(["Carried-over days: 3.5 days still to use by 31 Mar 2027."]);
});

it.each([
  [
    { days: null, maxDays: 5, expiresOn: "2027-03-31" },
    "Unused days carry over: up to 5 days, to use by 31 Mar 2027.",
  ],
  [{ days: null, maxDays: 5, expiresOn: null }, "Unused days carry over: up to 5 days."],
  [
    { days: null, maxDays: null, expiresOn: "2027-03-31" },
    "All unused days carry over, to use by 31 Mar 2027.",
  ],
  [{ days: null, maxDays: null, expiresOn: null }, "All unused days carry over."],
  [
    { days: 5.5, maxDays: null, expiresOn: "2027-03-31" },
    "Into the next leave year: 5.5 days, to use by 31 Mar 2027.",
  ],
  [{ days: 5.5, maxDays: null, expiresOn: null }, "Into the next leave year: 5.5 days."],
])("says what carries over next for %j", (nextCarryOver, expected) => {
  expect(carryOverSentences({ carryOverExpiry: null, nextCarryOver })).toEqual([expected]);
});

it("says nothing without carried-over days", () => {
  expect(carryOverSentences({ carryOverExpiry: null, nextCarryOver: null })).toEqual([]);
  const usedUp = { days: 0, date: "2027-03-31" };
  expect(carryOverSentences({ carryOverExpiry: usedUp, nextCarryOver: null })).toEqual([]);
});
