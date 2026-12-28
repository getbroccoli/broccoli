import { expect, it } from "vitest";

import { formatMoney, formatNumber } from "./formatNumber";

it("groups a whole number's thousands without decimals", () => {
  expect(formatNumber(1650)).toBe("1,650");
});

it("keeps a number's decimals, at most two", () => {
  expect(formatNumber(137.5)).toBe("137.5");
  expect(formatNumber(137.567)).toBe("137.57");
});

it.each([
  { value: 1650, currency: "GBP", text: "£1,650.00" },
  { value: 137.5, currency: "GBP", text: "£137.50" },
  { value: 1650, currency: "JPY", text: "JP¥1,650" },
])("shows $value $currency as $text", ({ value, currency, text }) => {
  expect(formatMoney(value, currency)).toBe(text);
});
