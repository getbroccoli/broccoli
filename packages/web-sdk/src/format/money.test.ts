import { expect, it } from "vitest";

import { CURRENCY_CODES, formatMoneyValue, parseMoneyAmount } from "./index";

it.for([
  ["18640", "GBP", "£186.40"],
  ["15000", "GBP", "£150.00"],
  ["18000", "EUR", "€180.00"],
  ["1000", "JPY", "¥1,000"],
  ["1234", "BHD", "BHD\u00a01.234"],
  ["1500", "IQD", "IQD\u00a01.500"],
  ["-5", "GBP", "-£0.05"],
  ["9007199254740993", "GBP", "£90,071,992,547,409.93"],
] as const)("shows %s %s as %s", ([minor, currency, text]) => {
  expect(formatMoneyValue({ minor, currency })).toBe(text);
});

it.for([
  ["12.5", "EUR", "1250"],
  ["186.4", "GBP", "18640"],
  ["-0.05", "GBP", "-5"],
  ["1000", "JPY", "1000"],
  ["1.234", "BHD", "1234"],
  ["1.5", "IQD", "1500"],
  ["90071992547409.93", "GBP", "9007199254740993"],
] as const)("parses the amount %s %s to %s minor units", ([text, currency, minor]) => {
  expect(parseMoneyAmount(text, currency)).toEqual({ minor, currency });
});

it.for([
  { name: "more decimals than pence", text: "1.234", currency: "GBP" },
  { name: "decimals in yen", text: "1.5", currency: "JPY" },
  { name: "an unknown currency", text: "1", currency: "ZZZ" },
  { name: "an object property as currency", text: "1", currency: "constructor" },
  { name: "grouping", text: "1,000", currency: "GBP" },
  { name: "whitespace", text: " 1", currency: "GBP" },
  { name: "an exponent", text: "1e3", currency: "GBP" },
  { name: "a plus sign", text: "+1", currency: "GBP" },
  { name: "a trailing dot", text: "1.", currency: "GBP" },
  { name: "a leading dot", text: ".5", currency: "GBP" },
  { name: "empty text", text: "", currency: "GBP" },
])("refuses an amount with $name", ({ text, currency }) => {
  expect(parseMoneyAmount(text, currency)).toBeNull();
});

it("lists unique ISO currency codes in order, without the XXX no-currency code", () => {
  expect(CURRENCY_CODES).toEqual(
    expect.arrayContaining(["GBP", "EUR", "USD", "JPY", "BHD", "IQD"]),
  );
  expect(CURRENCY_CODES).not.toContain("XXX");
  expect(CURRENCY_CODES.every((code) => /^[A-Z]{3}$/.test(code))).toBe(true);
  expect(CURRENCY_CODES).toEqual([...new Set(CURRENCY_CODES)].sort());
});
