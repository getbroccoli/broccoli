import { parseMoneyAmount } from "@getbroccoli/sdk/money";
import { describe, expect, it } from "vitest";

import {
  cardRate,
  convertMinor,
  differsFromReference,
  isUsableRate,
  shareCharged,
  tenPlaces,
} from "./foreignAmount";

// The same cases as web/foreignMoney.test.ts: change both together.
const CONVERSIONS = [
  ["50.00", "EUR", "0.8624000000", "GBP", 4312n],
  ["30.00", "EUR", "0.8624000000", "GBP", 2587n],
  ["0.01", "EUR", "0.5000000000", "GBP", 1n],
  ["0.03", "EUR", "0.4999999999", "GBP", 1n],
  ["1500", "JPY", "0.0050000000", "GBP", 750n],
  ["10.00", "GBP", "199.55", "JPY", 1996n],
  ["1.234", "BHD", "2.1", "GBP", 259n],
  ["1.00", "GBP", "0.4765", "BHD", 477n],
] as const;

const CARD_RATES = [
  ["160.74", "GBP", "180.00", "EUR", "0.8930000000"],
  ["40.00", "GBP", "50.00", "EUR", "0.8000000000"],
  ["2.00", "GBP", "3.00", "EUR", "0.6666666667"],
  ["7.50", "GBP", "1500", "JPY", "0.0050000000"],
  ["2.10", "GBP", "1.000", "BHD", "2.1000000000"],
] as const;

const TOLERANCES = [
  ["0.8930000000", "0.8624000000", 2, true],
  ["0.8930000000", "0.8624000000", 5, false],
  ["1.0200000000", "1.0000000000", 2, false],
  ["1.0200000001", "1.0000000000", 2, true],
  ["0.9799999999", "1.0000000000", 2, true],
  ["0.8624000000", "0.8624000000", 0, false],
] as const;

it.each(CONVERSIONS)("converts %s %s at %s to %s", (amount, from, rate, to, minor) => {
  expect(convertMinor(minorOf(amount, from), rate, from, to)).toBe(minor);
});

it("converts nothing to nothing", () => {
  expect(convertMinor(0n, "0.8624000000", "EUR", "GBP")).toBe(0n);
});

it.each(CARD_RATES)("a card charge of %s %s for %s %s is %s", (charged, to, amount, from, rate) => {
  expect(cardRate(minorOf(charged, to), minorOf(amount, from), to, from)).toBe(rate);
});

it.each(TOLERANCES)(
  "%s beside %s with %s% allowed differs: %s",
  (rate, reference, percent, differs) => {
    expect(differsFromReference(rate, reference, percent)).toBe(differs);
  },
);

describe("shareCharged", () => {
  it.each([
    { split: "one line", charged: 999n, foreign: [1234n], shares: [999n] },
    { split: "an even split", charged: 1000n, foreign: [500n, 500n], shares: [500n, 500n] },
    { split: "a tie, first line", charged: 1001n, foreign: [1n, 1n], shares: [500n, 501n] },
    {
      split: "a penny over",
      charged: 1000n,
      foreign: [401n, 400n, 400n],
      shares: [334n, 333n, 333n],
    },
    { split: "tiny lines", charged: 300n, foreign: [1000n, 1n, 1n], shares: [298n, 1n, 1n] },
  ])("shares $split", ({ charged, foreign, shares }) => {
    expect(shareCharged(charged, foreign)).toEqual(shares);
  });

  it("adds up to the charge and pays every one of 50 lines", () => {
    const foreign = [90_000n, ...Array.from({ length: 49 }, (_, index) => BigInt(1 + (index % 7)))];
    for (const charged of [50n, 75n, 99n, 1_000n, 77_777n]) {
      const shares = shareCharged(charged, foreign);
      expect(shares.reduce((sum, share) => sum + share, 0n)).toBe(charged);
      expect(shares.every((share) => share > 0n)).toBe(true);
    }
  });
});

it.each([
  ["0.0000000001", true],
  ["9999999999.9999999999", true],
  ["0.0000000000", false],
  ["10000000000.0000000000", false],
])("a rate of %s can be used: %s", (rate, usable) => {
  expect(isUsableRate(rate)).toBe(usable);
});

it.each([
  ["1", "1.0000000000"],
  ["0.86", "0.8600000000"],
  ["0.0000000001", "0.0000000001"],
])("stores a rate of %s as %s", (rate, stored) => {
  expect(tenPlaces(rate)).toBe(stored);
});

function minorOf(amount: string, currency: string): bigint {
  return parseMoneyAmount(amount, currency)!.minor;
}
