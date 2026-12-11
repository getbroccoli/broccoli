import { expect, it } from "vitest";

import { formatMoney, formatNumber } from "./formatNumber";

it("groups a whole number's thousands without decimals", () => {
  expect(formatNumber(1650)).toBe("1,650");
});

it("keeps a number's decimals, at most two", () => {
  expect(formatNumber(137.5)).toBe("137.5");
  expect(formatNumber(137.567)).toBe("137.57");
});

it("shows money with its currency and no pence when the value is whole", () => {
  expect(formatMoney(1650, "GBP")).toBe("£1,650");
});

it("shows money's pence when the value has any", () => {
  expect(formatMoney(137.5, "GBP")).toBe("£137.50");
});
