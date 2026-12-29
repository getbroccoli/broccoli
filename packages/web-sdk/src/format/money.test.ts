import { expect, it } from "vitest";

import { CURRENCY_CODES, formatMoneyValue, moneyAmountText, parseMoneyAmount } from "./index";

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
  ["9600", "GBP", "96.00"],
  ["5", "GBP", "0.05"],
  ["1500", "JPY", "1500"],
] as const)("shows %s %s to edit as %s", ([minor, currency, text]) => {
  expect(moneyAmountText({ minor, currency })).toBe(text);
});

it("distinguishes equal amounts in US and Canadian dollars", () => {
  const minor = "1250";

  expect(formatMoneyValue({ minor, currency: "USD" })).not.toBe(
    formatMoneyValue({ minor, currency: "CAD" }),
  );
});

it.for([
  ["empty", ""],
  ["blank", " "],
  ["hexadecimal", "0x10"],
  ["above int64", "9223372036854775808"],
  ["below int64", "-9223372036854775809"],
  ["padded beyond 19 digits", "00000000000000000001"],
] as const)("refuses minor text that is %s when formatting money", ([, minor]) => {
  expect(() => formatMoneyValue({ minor, currency: "GBP" })).toThrow(Error);
});

it.for([
  { name: "a number as minor", value: { minor: 18640 as unknown as string, currency: "GBP" } },
  { name: "an array as minor", value: { minor: ["18640"] as unknown as string, currency: "GBP" } },
  { name: "a number as currency", value: { minor: "18640", currency: 826 as unknown as string } },
  {
    name: "an array as currency",
    value: { minor: "18640", currency: ["GBP"] as unknown as string },
  },
])("refuses to format money with $name", ({ value }) => {
  expect(() => formatMoneyValue(value)).toThrow(Error);
});

it.for([
  ["12.5", "EUR", "1250"],
  ["186.4", "GBP", "18640"],
  ["-0.05", "GBP", "-5"],
  ["1000", "JPY", "1000"],
  ["1.234", "BHD", "1234"],
  ["1.5", "IQD", "1500"],
  ["90071992547409.93", "GBP", "9007199254740993"],
  ["000000000000092233720368547758.07", "GBP", "9223372036854775807"],
  ["-92233720368547758.08", "GBP", "-9223372036854775808"],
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
  { name: "too many significant digits", text: "123456789012345678.90", currency: "GBP" },
  { name: "a number as text", text: 186.4 as unknown as string, currency: "GBP" },
  { name: "an array as text", text: ["186.4"] as unknown as string, currency: "GBP" },
  { name: "a number as currency", text: "186.4", currency: 826 as unknown as string },
  { name: "an array as currency", text: "186.4", currency: ["GBP"] as unknown as string },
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
