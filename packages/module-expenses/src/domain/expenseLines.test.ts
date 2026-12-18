import { describe, expect, it } from "vitest";

import { expenseLinesChange, priceLines, vatInside } from "./expenseLines";

const MEALS = "019b0000-0000-7000-8000-000000000001";
const TRAVEL = "019b0000-0000-7000-8000-000000000002";

describe("vatInside", () => {
  it("finds the standard-rate VAT inside a gross amount", () => {
    expect(vatInside(18_000n, "standard_20")).toBe(3_000n);
  });

  it("rounds half a penny up", () => {
    expect(vatInside(3n, "standard_20")).toBe(1n);
    expect(vatInside(2n, "standard_20")).toBe(0n);
  });

  it("has no VAT on zero-rated or VAT-free amounts", () => {
    expect(vatInside(4_520n, "zero_rated")).toBe(0n);
    expect(vatInside(4_520n, "no_vat")).toBe(0n);
  });
});

describe("priceLines", () => {
  it("numbers the lines, adds their VAT and totals them", () => {
    const priced = priceLines([
      { categoryId: MEALS, description: "Dinner", amountMinor: 3_000n, vatRate: "standard_20" },
      { categoryId: TRAVEL, description: null, amountMinor: 1_250n, vatRate: "zero_rated" },
    ]);

    expect(priced).toEqual({
      lines: [
        {
          position: 1,
          categoryId: MEALS,
          description: "Dinner",
          amountMinor: 3_000n,
          vatRate: "standard_20",
          vatMinor: 500n,
        },
        {
          position: 2,
          categoryId: TRAVEL,
          description: null,
          amountMinor: 1_250n,
          vatRate: "zero_rated",
          vatMinor: 0n,
        },
      ],
      totalMinor: 4_250n,
      vatMinor: 500n,
    });
  });

  it("refuses an expense without lines", () => {
    expect(() => priceLines([])).toThrowError(
      expect.objectContaining({ fieldErrors: [{ field: "lines", code: "required" }] }),
    );
  });

  it("refuses a line of zero or less, naming it", () => {
    expect(() =>
      priceLines([
        { categoryId: MEALS, description: null, amountMinor: 100n, vatRate: "no_vat" },
        { categoryId: MEALS, description: null, amountMinor: 0n, vatRate: "no_vat" },
      ]),
    ).toThrowError(
      expect.objectContaining({ fieldErrors: [{ field: "lines.1.amount", code: "positive" }] }),
    );
  });
});

describe("expenseLinesChange", () => {
  const names = new Map([
    [MEALS, "Meals"],
    [TRAVEL, "Travel"],
  ]);

  it("shows the lines before and after as one change", () => {
    const before = [{ categoryId: MEALS, amountMinor: 3_000n }];
    const after = [
      { categoryId: MEALS, amountMinor: 3_500n },
      { categoryId: TRAVEL, amountMinor: 1_250n },
    ];

    expect(expenseLinesChange(before, after, "GBP", names)).toEqual({
      field: "lines",
      oldValue: "Meals £30.00",
      newValue: "Meals £35.00, Travel £12.50",
    });
  });

  it("is no change when the lines read the same", () => {
    const lines = [{ categoryId: MEALS, amountMinor: 3_000n }];

    expect(expenseLinesChange(lines, lines, "GBP", names)).toBeNull();
  });
});
