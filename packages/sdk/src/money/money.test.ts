import { expect, it } from "vitest";

import {
  addMoney,
  CURRENCY_MINOR_UNITS,
  moneyAmountText,
  moneyJson,
  moneyText,
  multiplyMoney,
  parseCurrencyCode,
  parseMoney,
  parseMoneyAmount,
  splitMoney,
  subtractMoney,
  totalsByCurrency,
} from "./index";

const ABOVE_2_53 = 9007199254740993n;

it.for([
  ["GBP", 2],
  ["EUR", 2],
  ["USD", 2],
  ["JPY", 0],
  ["BHD", 3],
  ["IQD", 3],
] as const)("knows %s has %i minor digits", ([code, scale]) => {
  expect(CURRENCY_MINOR_UNITS[code]).toBe(scale);
});

it("lists only ISO currencies, without the XXX no-currency code", () => {
  expect(Object.keys(CURRENCY_MINOR_UNITS)).not.toContain("XXX");
  expect(Object.keys(CURRENCY_MINOR_UNITS).every((code) => /^[A-Z]{3}$/.test(code))).toBe(true);
});

it("parses a known currency code", () => {
  expect(parseCurrencyCode("EUR")).toBe("EUR");
});

it.for([["ZZZ"], ["XXX"], ["gbp"], [null], [826], [undefined]])(
  "refuses %j as a currency code",
  ([text]) => {
    expect(parseCurrencyCode(text)).toBeNull();
  },
);

it("parses money from its JSON form", () => {
  expect(parseMoney({ minor: "18640", currency: "GBP" })).toEqual({
    minor: 18640n,
    currency: "GBP",
  });
});

it.for(["-9223372036854775808", "9223372036854775807", "0", "-5"])(
  "parses the integer minor %s within int64",
  (minor) => {
    expect(parseMoney({ minor, currency: "GBP" })).toEqual({
      minor: BigInt(minor),
      currency: "GBP",
    });
  },
);

it.for([
  { name: "an unknown currency", value: { minor: "100", currency: "ZZZ" } },
  { name: "a lowercase currency", value: { minor: "100", currency: "gbp" } },
  { name: "a decimal minor", value: { minor: "1.5", currency: "GBP" } },
  { name: "an exponent minor", value: { minor: "1e3", currency: "GBP" } },
  { name: "a plus sign", value: { minor: "+100", currency: "GBP" } },
  { name: "surrounding whitespace", value: { minor: " 100", currency: "GBP" } },
  { name: "a leading zero", value: { minor: "0100", currency: "GBP" } },
  { name: "negative zero", value: { minor: "-0", currency: "GBP" } },
  { name: "an empty minor", value: { minor: "", currency: "GBP" } },
  { name: "a minor above int64", value: { minor: "9223372036854775808", currency: "GBP" } },
  { name: "a minor below int64", value: { minor: "-9223372036854775809", currency: "GBP" } },
  { name: "more than 19 minor digits", value: { minor: "12345678901234567890", currency: "GBP" } },
  { name: "a padded 20-digit minor", value: { minor: "00000000000000000001", currency: "GBP" } },
  { name: "a number minor", value: { minor: 100, currency: "GBP" } },
  { name: "a missing currency", value: { minor: "100" } },
  { name: "a missing minor", value: { currency: "GBP" } },
  { name: "a string", value: "100 GBP" },
  { name: "null", value: null },
])("refuses money with $name", ({ value }) => {
  expect(parseMoney(value)).toBeNull();
});

it("writes money's JSON form with an exact minor above 2^53", () => {
  expect(moneyJson({ minor: ABOVE_2_53, currency: "GBP" })).toEqual({
    minor: "9007199254740993",
    currency: "GBP",
  });
});

it.for([
  { name: "an unsupported currency code", money: { minor: 100n, currency: "ZZZ" } },
  { name: "a minor above signed int64", money: { minor: 9223372036854775808n, currency: "GBP" } },
  { name: "a minor below signed int64", money: { minor: -9223372036854775809n, currency: "GBP" } },
])("refuses money JSON with $name", ({ money }) => {
  expect(() => moneyJson(money)).toThrow(Error);
});

it.for([
  ["GBP", -9223372036854775808n, "-9223372036854775808"],
  ["GBP", 9223372036854775807n, "9223372036854775807"],
] as const)(
  "round-trips the signed int64 boundary %s %s through money JSON",
  ([currency, minor, text]) => {
    const money = { minor, currency };

    expect(moneyJson(money)).toEqual({ minor: text, currency });
    expect(parseMoney(moneyJson(money))).toEqual(money);
  },
);

it("keeps arithmetic results beyond the signed int64 range in memory", () => {
  expect(addMoney(gbp(9223372036854775807n), gbp(1n))).toEqual(gbp(9223372036854775808n));
  expect(subtractMoney(gbp(-9223372036854775808n), gbp(1n))).toEqual(gbp(-9223372036854775809n));
});

it.for([
  ["186.4", "GBP", 18640n],
  ["186.4", "EUR", 18640n],
  ["-0.05", "GBP", -5n],
  ["1000", "JPY", 1000n],
  ["1.234", "BHD", 1234n],
  ["1.5", "IQD", 1500n],
  ["90071992547409.93", "GBP", ABOVE_2_53],
  ["000000000000092233720368547758.07", "GBP", 9223372036854775807n],
  ["-92233720368547758.08", "GBP", -9223372036854775808n],
] as const)("parses the amount %s %s to %i minor units", ([text, currency, minor]) => {
  expect(parseMoneyAmount(text, currency)).toEqual({ minor, currency });
});

it.for([
  { name: "more decimals than pence", text: "1.234", currency: "GBP" },
  { name: "decimals in yen", text: "1.5", currency: "JPY" },
  { name: "an unknown currency", text: "1", currency: "ZZZ" },
  { name: "grouping", text: "1,000", currency: "GBP" },
  { name: "whitespace", text: " 1", currency: "GBP" },
  { name: "an exponent", text: "1e3", currency: "GBP" },
  { name: "a plus sign", text: "+1", currency: "GBP" },
  { name: "a trailing dot", text: "1.", currency: "GBP" },
  { name: "a leading dot", text: ".5", currency: "GBP" },
  { name: "a currency symbol", text: "£1", currency: "GBP" },
  { name: "empty text", text: "", currency: "GBP" },
  { name: "too many significant digits", text: "123456789012345678.90", currency: "GBP" },
  { name: "a number as text", text: 186.4 as unknown as string, currency: "GBP" },
  { name: "an array as text", text: ["186.4"] as unknown as string, currency: "GBP" },
  { name: "a number as currency", text: "186.4", currency: 826 as unknown as string },
  { name: "an array as currency", text: "186.4", currency: ["GBP"] as unknown as string },
])("refuses an amount with $name", ({ text, currency }) => {
  expect(parseMoneyAmount(text, currency)).toBeNull();
});

it.for([
  [18640n, "GBP", "186.40"],
  [-5n, "GBP", "-0.05"],
  [1000n, "JPY", "1000"],
  [1234n, "BHD", "1.234"],
  [1500n, "IQD", "1.500"],
  [ABOVE_2_53, "GBP", "90071992547409.93"],
] as const)("writes %i %s as the plain amount %s", ([minor, currency, text]) => {
  expect(moneyAmountText({ minor, currency })).toBe(text);
});

it.for([
  [18640n, "GBP", "£186.40"],
  [15000n, "GBP", "£150.00"],
  [18000n, "EUR", "€180.00"],
  [1000n, "JPY", "¥1,000"],
  [1234n, "BHD", "BHD\u00a01.234"],
  [1500n, "IQD", "IQD\u00a01.500"],
  [-5n, "GBP", "-£0.05"],
  [ABOVE_2_53, "GBP", "£90,071,992,547,409.93"],
] as const)("shows %i %s as %s", ([minor, currency, text]) => {
  expect(moneyText({ minor, currency })).toBe(text);
});

it("distinguishes equal amounts in US and Canadian dollars", () => {
  const minor = 1250n;

  expect(moneyText({ minor, currency: "USD" })).not.toBe(moneyText({ minor, currency: "CAD" }));
});

it("adds money exactly", () => {
  expect(addMoney(gbp(10n), gbp(20n))).toEqual(gbp(30n));
});

it("adds money above 2^53 exactly", () => {
  expect(addMoney(gbp(ABOVE_2_53), gbp(2n))).toEqual(gbp(9007199254740995n));
});

it("subtracts money exactly", () => {
  expect(subtractMoney(gbp(10n), gbp(25n))).toEqual(gbp(-15n));
});

it("refuses to add money in different currencies without showing the amounts", () => {
  expect(() => addMoney(gbp(18640n), { minor: 100n, currency: "EUR" })).toThrow(
    new Error("Money in different currencies cannot be added"),
  );
});

it("refuses to subtract money in different currencies without showing the amounts", () => {
  expect(() => subtractMoney(gbp(18640n), { minor: 100n, currency: "EUR" })).toThrow(
    new Error("Money in different currencies cannot be subtracted"),
  );
});

it.for([
  [5n, "0.5", 3n],
  [-5n, "0.5", -3n],
  [1001n, "0.5", 501n],
  [-1001n, "0.5", -501n],
  [18640n, "1.175", 21902n],
  [100n, "-1.5", -150n],
  [ABOVE_2_53, "1", ABOVE_2_53],
  [ABOVE_2_53, "2", 18014398509481986n],
] as const)("multiplies %i by %s to %i, rounding half away from zero", ([minor, rate, product]) => {
  expect(multiplyMoney(gbp(minor), rate)).toEqual(gbp(product));
});

it.for(["", "1.", ".5", "1e3", "+1", " 1", "1,5", "abc"])(
  "refuses to multiply by the rate %j",
  (rate) => {
    expect(() => multiplyMoney(gbp(100n), rate)).toThrow(Error);
  },
);

it.for([
  { name: "a number", rate: 1 as unknown as string },
  { name: "an array", rate: ["1"] as unknown as string },
])("refuses to multiply by the nonprimitive rate $name", ({ rate }) => {
  expect(() => multiplyMoney(gbp(100n), rate)).toThrow(
    new Error("Money cannot be multiplied by an invalid rate"),
  );
});

it.for([
  [100n, 3, [34n, 33n, 33n]],
  [-100n, 3, [-34n, -33n, -33n]],
  [1n, 5, [1n, 0n, 0n, 0n, 0n]],
  [0n, 3, [0n, 0n, 0n]],
  [100n, 1, [100n]],
] as const)("splits %i minor into %i parts", ([minor, parts, expected]) => {
  expect(splitMoney(gbp(minor), parts)).toEqual(expected.map(gbp));
});

it("splits money above 2^53 into parts that sum to it exactly", () => {
  const parts = splitMoney(gbp(ABOVE_2_53), 2);

  expect(parts).toEqual([gbp(4503599627370497n), gbp(4503599627370496n)]);
});

it("keeps the currency of the parts it splits", () => {
  expect(splitMoney({ minor: 1000n, currency: "JPY" }, 2)).toEqual([
    { minor: 500n, currency: "JPY" },
    { minor: 500n, currency: "JPY" },
  ]);
});

it.for([0, -1, 1.5, Number.NaN])("refuses to split into %d parts", (parts) => {
  expect(() => splitMoney(gbp(100n), parts)).toThrow(Error);
});

it("totals money per currency in first-seen order, never converting", () => {
  expect(totalsByCurrency([gbp(100n), eur(50n), gbp(25n)])).toEqual([gbp(125n), eur(50n)]);
});

it("totals money in one currency to one subtotal", () => {
  expect(totalsByCurrency([gbp(100n), gbp(25n)])).toEqual([gbp(125n)]);
});

it("totals no money to no subtotals", () => {
  expect(totalsByCurrency([])).toEqual([]);
});

it("keeps each currency's own minor units in its subtotal", () => {
  expect(
    totalsByCurrency([
      { minor: 1000n, currency: "JPY" },
      { minor: 1005n, currency: "BHD" },
    ]),
  ).toEqual([
    { minor: 1000n, currency: "JPY" },
    { minor: 1005n, currency: "BHD" },
  ]);
});

it("leaves the values it totals unchanged", () => {
  const values = [gbp(100n), gbp(25n)];

  totalsByCurrency(values);

  expect(values).toEqual([gbp(100n), gbp(25n)]);
});

function gbp(minor: bigint) {
  return { minor, currency: "GBP" };
}

function eur(minor: bigint) {
  return { minor, currency: "EUR" };
}
