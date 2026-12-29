import { expect, it } from "vitest";

import {
  abroadPeriodParts,
  HMRC_UK_PER_DIEM,
  MAX_PER_DIEM_DAYS,
  partsMinor,
  perDiemPeriods,
  ukPeriodParts,
  taxablePart,
} from "./perDiem";

it.each([
  { pays: 6000n, hmrc: 6000n, taxable: 0n },
  { pays: 6001n, hmrc: 6000n, taxable: 1n },
  { pays: 5999n, hmrc: 6000n, taxable: 0n },
  { pays: 0n, hmrc: 0n, taxable: 0n },
])("taxes $taxable of $pays when HMRC allows $hmrc", ({ pays, hmrc, taxable }) => {
  expect(taxablePart(pays, hmrc)).toBe(taxable);
});

it("keeps a day trip in one period", () => {
  expect(perDiemPeriods("2027-01-04T07:30", "2027-01-04T21:15")).toEqual([
    { start: "2027-01-04T07:30", end: "2027-01-04T21:15", minutes: 825 },
  ]);
});

it("splits a trip into 24-hour periods from leaving and the remaining time", () => {
  expect(perDiemPeriods("2027-01-04T06:10", "2027-01-06T22:40")).toEqual([
    { start: "2027-01-04T06:10", end: "2027-01-05T06:10", minutes: 1440 },
    { start: "2027-01-05T06:10", end: "2027-01-06T06:10", minutes: 1440 },
    { start: "2027-01-06T06:10", end: "2027-01-06T22:40", minutes: 990 },
  ]);
});

it("stops splitting a trip one period past the longest one", () => {
  expect(perDiemPeriods("0002-01-01T00:00", "2027-01-01T00:00")).toHaveLength(
    MAX_PER_DIEM_DAYS + 1,
  );
});

it("pays the UK ten-hour rate and late supplement even when lunch is provided", () => {
  expect(
    partsMinor(
      ukPeriodParts(
        { start: "2027-01-04T07:30", end: "2027-01-04T21:15", minutes: 825 },
        ["lunch"],
        HMRC_UK_PER_DIEM,
      ),
    ),
  ).toBe(2000n);
});

it("shows a UK period as its hour rate and late supplement", () => {
  expect(
    ukPeriodParts(
      { start: "2027-01-04T07:30", end: "2027-01-04T21:15", minutes: 825 },
      [],
      HMRC_UK_PER_DIEM,
    ),
  ).toEqual([
    { rule: "uk_ten_hours", meal: null, minor: 1000n },
    { rule: "uk_late_supplement", meal: null, minor: 1000n },
  ]);
});

it("pays nothing for a UK trip shorter than five hours", () => {
  expect(
    partsMinor(
      ukPeriodParts(
        { start: "2027-01-04T16:30", end: "2027-01-04T21:29", minutes: 299 },
        [],
        HMRC_UK_PER_DIEM,
      ),
    ),
  ).toBe(0n);
});

it("pays the UK fifteen-hour rate without adding a late supplement", () => {
  expect(
    partsMinor(
      ukPeriodParts(
        { start: "2027-01-04T06:00", end: "2027-01-04T21:00", minutes: 900 },
        [],
        HMRC_UK_PER_DIEM,
      ),
    ),
  ).toBe(2500n);
});

it("pays nothing in the UK when all three meals are provided", () => {
  expect(
    partsMinor(
      ukPeriodParts(
        { start: "2027-01-04T06:00", end: "2027-01-04T21:00", minutes: 900 },
        ["breakfast", "lunch", "dinner"],
        HMRC_UK_PER_DIEM,
      ),
    ),
  ).toBe(0n);
});

it("pays the Paris full-day rate for 24 hours with no meals provided", () => {
  expect(partsMinor(abroadPeriodParts(FULL_DAY, [], PARIS, MEAL_PERCENTS))).toBe(11700n);
});

it("deducts breakfast from the Paris full-day rate", () => {
  expect(partsMinor(abroadPeriodParts(FULL_DAY, ["breakfast"], PARIS, MEAL_PERCENTS))).toBe(9360n);
});

it("deducts Berlin breakfast and lunch from the full-day rate on an over-ten-hour trip", () => {
  expect(
    partsMinor(
      abroadPeriodParts(
        { start: "2027-01-04T06:10", end: "2027-01-04T22:40", minutes: 990 },
        ["breakfast", "lunch"],
        BERLIN,
        MEAL_PERCENTS,
      ),
    ),
  ).toBe(2230n);
});

it("shows a period abroad as its rate less each meal provided", () => {
  expect(abroadPeriodParts(FULL_DAY, ["breakfast"], PARIS, MEAL_PERCENTS)).toEqual([
    { rule: "abroad_full_day", meal: null, minor: 11700n },
    { rule: "abroad_meal_provided", meal: "breakfast", minor: -2340n },
  ]);
});

it("pays nothing abroad for a trip shorter than five hours", () => {
  expect(
    partsMinor(
      abroadPeriodParts(
        { start: "2027-01-04T06:10", end: "2027-01-04T11:09", minutes: 299 },
        [],
        PARIS,
        MEAL_PERCENTS,
      ),
    ),
  ).toBe(0n);
});

it("floors the amount at zero when provided meals cost more than the period rate", () => {
  expect(
    partsMinor(
      abroadPeriodParts(
        { start: "2027-01-04T06:10", end: "2027-01-04T12:10", minutes: 360 },
        ["lunch", "dinner"],
        PARIS,
        MEAL_PERCENTS,
      ),
    ),
  ).toBe(0n);
});

it("adds no UK late supplement for a return at exactly 8pm", () => {
  expect(
    partsMinor(
      ukPeriodParts(
        { start: "2027-01-04T09:00", end: "2027-01-04T20:00", minutes: 660 },
        [],
        HMRC_UK_PER_DIEM,
      ),
    ),
  ).toBe(1000n);
});

it.for([
  [300, 0n],
  [600, 4000n],
] as const)("pays %i minutes abroad at the rate below it", ([minutes, minor]) => {
  expect(
    partsMinor(
      abroadPeriodParts(
        { start: "2027-01-04T06:00", end: "2027-01-04T16:00", minutes },
        [],
        PARIS,
        MEAL_PERCENTS,
      ),
    ),
  ).toBe(minor);
});

const FULL_DAY = { start: "2027-01-04T06:10", end: "2027-01-05T06:10", minutes: 1440 };
const PARIS = { over5hMinor: 4000n, over10hMinor: 8650n, fullDayMinor: 11700n };
const BERLIN = { over5hMinor: 2200n, over10hMinor: 6550n, fullDayMinor: 7200n };
const MEAL_PERCENTS = { breakfast: 20, lunch: 40, dinner: 40 };
