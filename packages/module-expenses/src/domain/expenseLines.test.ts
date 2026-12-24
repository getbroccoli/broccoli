import { parseMoneyAmount } from "@getbroccoli/sdk/money";
import { describe, expect, it } from "vitest";

import {
  accountsLineCells,
  expenseName,
  expenseLinesChange,
  priceLines,
  vatInside,
} from "./expenseLines";

const MEALS = "019b0000-0000-7000-8000-000000000001";
const TRAVEL = "019b0000-0000-7000-8000-000000000002";

// The same cases as web/expenseText.test.ts: change both together.
const VAT_CASES = [
  ["180.00", "standard_20", 3000n],
  ["0.03", "standard_20", 1n],
  ["0.02", "standard_20", 0n],
  ["0.21", "reduced_5", 1n],
  ["45.20", "zero_rated", 0n],
  ["45.20", "no_vat", 0n],
] as const;

it.each(VAT_CASES)("finds the VAT inside %s at %s: %s", (amount, rate, vat) => {
  expect(vatInside(parseMoneyAmount(amount, "GBP")!.minor, rate)).toBe(vat);
});

describe("priceLines", () => {
  it("numbers the lines, adds their VAT and totals them", () => {
    const priced = priceLines(
      [
        { categoryId: MEALS, description: "Dinner", amountMinor: 3_000n, vatRate: "standard_20" },
        { categoryId: TRAVEL, description: null, amountMinor: 1_250n, vatRate: "zero_rated" },
      ],
      true,
    );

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

  it("holds no VAT for a company that is not VAT registered", () => {
    const priced = priceLines(
      [{ categoryId: MEALS, description: null, amountMinor: 12_000n, vatRate: "standard_20" }],
      false,
    );

    expect(priced).toMatchObject({
      lines: [{ amountMinor: 12_000n, vatRate: "no_vat", vatMinor: 0n }],
      totalMinor: 12_000n,
      vatMinor: 0n,
    });
  });

  it("refuses an expense without lines", () => {
    expect(() => priceLines([], true)).toThrowError(
      expect.objectContaining({ fieldErrors: [{ field: "lines", code: "required" }] }),
    );
  });

  it("refuses a line of zero or less, naming it", () => {
    expect(() =>
      priceLines(
        [
          { categoryId: MEALS, description: null, amountMinor: 100n, vatRate: "no_vat" },
          { categoryId: MEALS, description: null, amountMinor: 0n, vatRate: "no_vat" },
        ],
        true,
      ),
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

    expect(expenseLinesChange(before, after, "GBP", names, "receipt")).toEqual({
      field: "lines",
      oldValue: "Meals £30.00",
      newValue: "Meals £35.00, Travel £12.50",
    });
  });

  it("is no change when the lines read the same", () => {
    const lines = [{ categoryId: MEALS, amountMinor: 3_000n }];

    expect(expenseLinesChange(lines, lines, "GBP", names, "receipt")).toBeNull();
  });

  it("reads a line without a category as Mileage", () => {
    expect(
      expenseLinesChange(
        [{ categoryId: null, amountMinor: 6_600n }],
        [{ categoryId: null, amountMinor: 7_375n }],
        "GBP",
        new Map<string, string>(),
        "mileage",
      ),
    ).toEqual({
      field: "lines",
      oldValue: "Mileage £66.00",
      newValue: "Mileage £73.75",
    });
  });
});

describe("accountsLineCells", () => {
  it("shows a mileage line's net, VAT, gross, miles, rate and taxable excess", () => {
    const cells = accountsLineCells({
      categoryName: "Mileage",
      amountMinor: 6_600n,
      vatMinor: 0n,
      vatRate: "no_vat",
      currency: "GBP",
      miles: "120.0",
      ratePence: 55,
      taxableMinor: 0n,
      originalCurrency: null,
      originalMinor: null,
      rate: null,
      source: null,
    });

    expect(cells).toEqual([
      "Mileage",
      "66.00",
      "0.00",
      "66.00",
      "",
      "",
      "",
      "",
      "",
      "120.0",
      "55",
      "0.00",
    ]);
  });

  it("shows a receipt line's net, VAT, gross and VAT percentage without miles", () => {
    const cells = accountsLineCells({
      categoryName: "Meals",
      amountMinor: 1_200n,
      vatMinor: 200n,
      vatRate: "standard_20",
      currency: "GBP",
      miles: null,
      ratePence: null,
      taxableMinor: 0n,
      originalCurrency: null,
      originalMinor: null,
      rate: null,
      source: null,
    });

    expect(cells).toEqual([
      "Meals",
      "10.00",
      "2.00",
      "12.00",
      "20",
      "",
      "",
      "",
      "",
      "",
      "",
      "0.00",
    ]);
  });

  it("shows a foreign dinner's original currency, amount, rate and source", () => {
    const cells = accountsLineCells({
      categoryName: "Meals",
      amountMinor: 4_312n,
      vatMinor: 719n,
      vatRate: "standard_20",
      currency: "GBP",
      miles: null,
      ratePence: null,
      taxableMinor: 0n,
      originalCurrency: "EUR",
      originalMinor: 5_000n,
      rate: "0.8624000000",
      source: "ECB_DAILY",
    });

    expect(cells).toEqual([
      "Meals",
      "35.93",
      "7.19",
      "43.12",
      "20",
      "EUR",
      "50.00",
      "0.8624000000",
      "ECB_DAILY",
      "",
      "",
      "0.00",
    ]);
  });
});

describe("expenseName", () => {
  const receipt = { kind: "receipt" as const, merchant: "LNER", description: "Leeds visit" };
  const mileage = { kind: "mileage" as const, merchant: null, description: null };
  const perDiem = { kind: "per_diem" as const, merchant: null, description: "Client visit" };
  const journey = { miles: "9880.0", destination: "York", returnJourney: false };

  it("names a receipt by its merchant", () => {
    expect(expenseName(receipt, undefined)).toBe("LNER");
  });

  it("names a journey by its miles and where it went, as the screens do", () => {
    expect(expenseName(mileage, journey)).toBe("Mileage · 9,880 miles to York");
    expect(expenseName(mileage, { ...journey, miles: "38.5", returnJourney: true })).toBe(
      "Mileage · 38.5 miles to York and back",
    );
  });

  it("names a per diem by its description", () => {
    expect(expenseName(perDiem, undefined)).toBe("Per diem · Client visit");
  });
});
