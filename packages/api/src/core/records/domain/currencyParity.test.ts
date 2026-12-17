import { CURRENCY_MINOR_UNITS, moneyText, parseMoneyAmount } from "@getbroccoli/sdk/money";
import {
  CURRENCY_CODES,
  formatMoneyValue,
  parseMoneyAmount as parseWebMoneyAmount,
} from "@getbroccoli/web-sdk/format";
import { expect, it } from "vitest";

// Each SDK keeps its own copy of the ISO scales, so this test keeps the two copies in step.

it("supports the same currencies in both SDKs", () => {
  expect([...CURRENCY_CODES].sort()).toEqual(Object.keys(CURRENCY_MINOR_UNITS).sort());
});

it.for(Object.entries(CURRENCY_MINOR_UNITS))(
  "parses and shows %s at its own %i digits in both SDKs",
  ([currency, scale]) => {
    const text = scale === 0 ? "1234" : `1234.${"5".repeat(scale)}`;
    const money = parseMoneyAmount(text, currency);

    expect(money).not.toBeNull();
    expect(parseWebMoneyAmount(text, currency)).toEqual({
      minor: money!.minor.toString(),
      currency,
    });
    expect(formatMoneyValue({ minor: money!.minor.toString(), currency })).toBe(moneyText(money!));
  },
);

it.for(Object.entries(CURRENCY_MINOR_UNITS))(
  "refuses one digit beyond %s's scale in both SDKs",
  ([currency, scale]) => {
    const text = `1.${"5".repeat(scale + 1)}`;

    expect(parseMoneyAmount(text, currency)).toBeNull();
    expect(parseWebMoneyAmount(text, currency)).toBeNull();
  },
);

it.for([
  ["186.4", "GBP", 18640n, "£186.40"],
  ["1000", "JPY", 1000n, "¥1,000"],
  ["1.234", "BHD", 1234n, "BHD\u00a01.234"],
  ["1.5", "IQD", 1500n, "IQD\u00a01.500"],
] as const)(
  "parses %s %s to %i minor units shown as %s in both SDKs",
  ([text, currency, minor, shown]) => {
    expect(parseMoneyAmount(text, currency)).toEqual({ minor, currency });
    expect(parseWebMoneyAmount(text, currency)).toEqual({ minor: minor.toString(), currency });
    expect(moneyText({ minor, currency })).toBe(shown);
    expect(formatMoneyValue({ minor: minor.toString(), currency })).toBe(shown);
  },
);

it("refuses the XXX no-currency code in both SDKs", () => {
  expect(parseMoneyAmount("1", "XXX")).toBeNull();
  expect(parseWebMoneyAmount("1", "XXX")).toBeNull();
});
