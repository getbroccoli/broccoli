import { expect, it } from "vitest";

import {
  amountText,
  inputOf,
  NEW_LINE,
  newValues,
  valuesAfterRefetch,
  valuesOf,
  withoutSplit,
} from "./expenseValues";

const PREMIER_INN = {
  merchant: "Premier Inn",
  spendDate: "2026-12-08",
  description: null,
  lines: [
    {
      category: { id: "accommodation" },
      description: "Room, 1 night",
      amount: { minor: "9600", currency: "GBP" },
      vatRate: "STANDARD_20",
    },
    {
      category: { id: "meals" },
      description: null,
      amount: { minor: "1200", currency: "GBP" },
      vatRate: "ZERO_RATED",
    },
  ],
} as const;

it("shows minor units as an amount to edit", () => {
  expect(amountText({ minor: "9600", currency: "GBP" })).toBe("96.00");
  expect(amountText({ minor: "5", currency: "GBP" })).toBe("0.05");
  expect(amountText({ minor: "1500", currency: "JPY" })).toBe("1500");
});

it("edits a saved expense and saves it back unchanged", () => {
  const values = valuesOf(PREMIER_INN);

  expect(values.split).toBe(true);
  expect(inputOf(values)).toEqual({
    merchant: "Premier Inn",
    spendDate: "2026-12-08",
    description: null,
    lines: [
      {
        categoryId: "accommodation",
        description: "Room, 1 night",
        amount: "96.00",
        vatRate: "STANDARD_20",
      },
      { categoryId: "meals", description: null, amount: "12.00", vatRate: "ZERO_RATED" },
    ],
  });
});

it("opens a foreign receipt with no rate as a foreign draft", () => {
  const values = valuesOf(
    {
      merchant: "Hotel",
      spendDate: "2026-12-08",
      description: null,
      lines: [],
      receiptTotal: { minor: "18000", currency: "EUR" },
    },
    "2026-12-10",
    "GBP",
  );

  expect(values.foreign).toEqual({
    currency: "EUR",
    source: "ECB_DAILY",
    rate: "",
    charged: "",
  });
  expect(values.lines).toEqual([
    { categoryId: "", description: "", amount: "180.00", vatRate: "STANDARD_20" },
  ]);
  expect(values.merchant).toBe("Hotel");
  expect(values.spendDate).toBe("2026-12-08");
});

it("keeps a receipt total in the company currency domestic", () => {
  const values = valuesOf(
    {
      merchant: "Hotel",
      spendDate: "2026-12-08",
      description: null,
      lines: [],
      receiptTotal: { minor: "9600", currency: "GBP" },
    },
    "2026-12-10",
    "GBP",
  );

  expect(values.foreign).toBeNull();
  expect(values.lines).toEqual([NEW_LINE]);
});

it("keeps a stored foreign rate and charged total", () => {
  const values = valuesOf(
    {
      merchant: "Hotel",
      spendDate: "2026-12-08",
      description: null,
      total: { minor: "15300", currency: "GBP" },
      foreign: { currency: "EUR", rate: "0.8500000000", source: "ECB_DAILY" },
      receiptTotal: { minor: "18000", currency: "EUR" },
      lines: [],
    },
    "2026-12-10",
    "GBP",
  );

  expect(values.foreign).toEqual({
    currency: "EUR",
    source: "ECB_DAILY",
    rate: "0.8500",
    charged: "153.00",
  });
});

it("keeps a domestically saved receipt domestic", () => {
  const values = valuesOf(
    {
      merchant: "Hotel",
      spendDate: "2026-12-08",
      description: null,
      total: { minor: "15300", currency: "GBP" },
      foreign: null,
      lines: [
        {
          category: { id: "meals" },
          description: null,
          amount: { minor: "15300", currency: "GBP" },
          vatRate: "STANDARD_20",
        },
      ],
      receiptTotal: { minor: "18000", currency: "EUR" },
    },
    "2026-12-10",
    "GBP",
  );

  expect(values.foreign).toBeNull();
  expect(values.lines).toEqual([
    { categoryId: "meals", description: "", amount: "153.00", vatRate: "STANDARD_20" },
  ]);
});

it("trims what was typed and leaves blank text out", () => {
  const values = {
    merchant: "  Pret  ",
    spendDate: "2026-12-12",
    description: " ",
    split: false,
    foreign: null,
    lines: [{ ...NEW_LINE, categoryId: "meals", amount: " 9.60 ", description: "  " }],
  };

  expect(inputOf(values)).toMatchObject({
    merchant: "Pret",
    description: null,
    lines: [{ amount: "9.60", description: null }],
  });
});

it("undoes a split into one line of the first category holding the whole sum", () => {
  const values = withoutSplit(valuesOf(PREMIER_INN), "GBP");

  expect(values.split).toBe(false);
  expect(values.lines).toEqual([
    { categoryId: "accommodation", description: "", amount: "108.00", vatRate: "STANDARD_20" },
  ]);
});

it("keeps a touched field and refetches an untouched one", () => {
  const local = { ...newValues("2026-12-10"), merchant: "Typed Cafe", spendDate: "2026-12-10" };
  const server = { ...newValues("2026-12-08"), merchant: "Pret", spendDate: "2026-12-08" };

  const values = valuesAfterRefetch(local, new Set(["merchant"] as const), server);

  expect(values.merchant).toBe("Typed Cafe");
  expect(values.spendDate).toBe("2026-12-08");
});
