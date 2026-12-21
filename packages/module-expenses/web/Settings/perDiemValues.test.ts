import { expect, it } from "vitest";

import { typedMinor, typedPercent } from "./perDiemValues";

it("reads a typed amount as minor units in its currency", () => {
  expect(typedMinor(" 25.5 ", "GBP")).toBe("2550");
  expect(typedMinor("0", "EUR")).toBe("0");
  expect(typedMinor("1200", "JPY")).toBe("1200");
});

it("refuses a negative, empty or over-precise amount", () => {
  expect(typedMinor("-1", "GBP")).toBeNull();
  expect(typedMinor("", "GBP")).toBeNull();
  expect(typedMinor("1.005", "GBP")).toBeNull();
});

it("reads a whole percent from 0 to 100 only", () => {
  expect(typedPercent("40")).toBe(40);
  expect(typedPercent("0")).toBe(0);
  expect(typedPercent("101")).toBeNull();
  expect(typedPercent("12.5")).toBeNull();
});
