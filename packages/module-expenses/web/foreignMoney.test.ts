import { expect, it } from "vitest";

import { companyMinor, impliedCardRate } from "./foreignMoney";

it("adds up the lines, each converted alone", () => {
  expect(companyMinor(["0.01", " 0.01 "], "EUR", "GBP", "0.5")).toBe(2n);
});

it.each([
  { without: "an amount", amounts: ["10.00", ""], rate: "0.86" },
  { without: "lines", amounts: [], rate: "0.86" },
  { without: "a rate", amounts: ["10.00"], rate: "0." },
  { without: "a rate above zero", amounts: ["10.00"], rate: "0.00" },
])("has no company total without $without", ({ amounts, rate }) => {
  expect(companyMinor(amounts, "EUR", "GBP", rate)).toBeNull();
});

it("works out the rate a card used from the lines together", () => {
  expect(impliedCardRate("160.74", ["100.00", "80.00"], "GBP", "EUR")).toBe("0.8930000000");
});

it("has no card rate before the charge is typed", () => {
  expect(impliedCardRate("", ["180.00"], "GBP", "EUR")).toBeNull();
});
