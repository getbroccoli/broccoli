import { expect, it } from "vitest";

import { categoryText, claimTitle, linesSum, selectedTotal } from "./expenseText";

it("adds up lines and the VAT their gross amounts hold", () => {
  const lines = [
    { amount: "96.00", vatRate: "STANDARD_20" },
    { amount: "12", vatRate: "ZERO_RATED" },
  ] as const;

  expect(linesSum(lines, "GBP")).toEqual({
    total: { minor: "10800", currency: "GBP" },
    vat: { minor: "1600", currency: "GBP" },
  });
});

it("rounds half a penny of VAT up, as the server does", () => {
  expect(linesSum([{ amount: "0.21", vatRate: "REDUCED_5" }], "GBP")?.vat.minor).toBe("1");
});

it.each(["", "abc", "1.234", "0", "-5"])("has no sum while an amount reads %j", (amount) => {
  expect(linesSum([{ amount, vatRate: "NO_VAT" }], "GBP")).toBeNull();
});

it("adds up the selected expenses only", () => {
  const rows = [
    { id: "a", total: { minor: "5430", currency: "GBP" } },
    { id: "b", total: { minor: "680", currency: "GBP" } },
    { id: "c", total: { minor: "999", currency: "GBP" } },
  ];

  expect(selectedTotal(rows, new Set(["a", "b"]))).toEqual({ minor: "6110", currency: "GBP" });
  expect(selectedTotal(rows, new Set())).toBeNull();
});

it("names each category of an expense once, in line order", () => {
  const lines = [
    { category: { name: "Accommodation" } },
    { category: { name: "Meals" } },
    { category: { name: "Accommodation" } },
  ];

  expect(categoryText(lines)).toBe("Accommodation, Meals");
});

it("titles a claim by its title, or by its submission date without one", () => {
  expect(claimTitle({ title: "Leeds trip", submittedAt: "2026-12-09T17:30:00Z" })).toBe(
    "Leeds trip",
  );
  expect(claimTitle({ title: null, submittedAt: "2026-12-09T17:30:00Z" })).toBe(
    "Claim of Wed 9 Dec",
  );
});
