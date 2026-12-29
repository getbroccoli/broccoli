import { expect, it } from "vitest";

import { parseMoneyAmount } from "../money";

import {
  cardRate,
  convertMinor,
  differsFromReference,
  formatRate,
  isUsableRate,
  parseRate,
} from ".";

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
  ["0.86244999995", "0.8624500000"],
  ["-0.00000000005", "-0.0000000001"],
])("reads a rate of %s as %s", (text, rate) => {
  expect(formatRate(parseRate(text))).toBe(rate);
});

function minorOf(amount: string, currency: string): bigint {
  return parseMoneyAmount(amount, currency)!.minor;
}
