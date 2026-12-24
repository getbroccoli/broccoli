import { describe, expect, it } from "vitest";

import type { ReceiptReadResult, ReceiptReading } from "@getbroccoli/sdk/files";

import { fillFromReceipt, type ReceiptFillInput } from "./receiptFill";

const MEALS = "019b0000-0000-7000-8000-000000000001";
const UNREAD = { unread: "missing" } as const;

const UNREAD_FIELDS: ReceiptReading = {
  merchant: UNREAD,
  date: UNREAD,
  total: UNREAD,
  currency: UNREAD,
  net: UNREAD,
  vatAmount: UNREAD,
  vatRate: UNREAD,
  tip: UNREAD,
  discount: UNREAD,
  receiptNumber: UNREAD,
  country: UNREAD,
  categoryName: UNREAD,
  items: UNREAD,
};

describe("fillFromReceipt", () => {
  it("fills no VAT for a company that is not VAT registered", () => {
    const filled = fillFromReceipt(baseInput({ vatRegistered: false }));

    expect(filled.line).toMatchObject({ amountMinor: 1_140n, vatRate: "no_vat", vatMinor: 0n });
    expect(filled.marks).toEqual(["merchant", "spend_date", "total", "category"]);
  });

  it("fills merchant, date, total, VAT and category from a Pret receipt", () => {
    expect(fillFromReceipt(baseInput({ result: pret() }))).toEqual({
      outcome: "filled",
      fieldCount: 5,
      merchant: "Pret",
      spendDate: "2026-12-08",
      line: {
        categoryId: MEALS,
        description: null,
        amountMinor: 1_140n,
        vatRate: "standard_20",
        vatMinor: 190n,
        originalMinor: null,
        originalCurrency: null,
      },
      totalMinor: 1_140n,
      receiptTotal: { minor: 1_140n, currency: "GBP" },
      foreign: null,
      marks: ["merchant", "spend_date", "total", "vat", "category"],
    });
  });

  it("skips a merchant below the confidence threshold, with the date still filled", () => {
    const filled = fillFromReceipt(baseInput({ result: pret({ merchant: field("Pret", 0.79) }) }));

    expect(filled).toMatchObject({
      outcome: "filled",
      fieldCount: 4,
      merchant: null,
      spendDate: "2026-12-08",
      marks: ["spend_date", "total", "vat", "category"],
    });
  });

  it("skips an unread merchant", () => {
    const filled = fillFromReceipt(baseInput({ result: pret({ merchant: UNREAD }) }));

    expect(filled).toMatchObject({
      merchant: null,
      marks: ["spend_date", "total", "vat", "category"],
    });
  });

  it("trims a merchant before storing it", () => {
    const filled = fillFromReceipt(baseInput({ result: pret({ merchant: field("  Pret  ") }) }));

    expect(filled.merchant).toBe("Pret");
  });

  it("skips a merchant longer than 200 characters after trimming", () => {
    const long = `  ${"a".repeat(201)}  `;
    const filled = fillFromReceipt(baseInput({ result: pret({ merchant: field(long) }) }));

    expect(filled).toMatchObject({
      merchant: null,
      marks: ["spend_date", "total", "vat", "category"],
    });
  });

  it("skips a spend date after today", () => {
    const filled = fillFromReceipt(baseInput({ result: pret({ date: field("2026-12-19") }) }));

    expect(filled).toMatchObject({
      spendDate: null,
      marks: ["merchant", "total", "vat", "category"],
    });
  });

  it("leaves a stored merchant, date, total and line untouched and ignores the read", () => {
    const filled = fillFromReceipt(
      baseInput({
        result: pret(),
        stored: {
          merchant: "Typed Cafe",
          spendDate: "2026-12-08",
          totalMinor: 1_140n,
          lineCount: 1,
        },
      }),
    );

    expect(filled).toMatchObject({
      outcome: "ignored",
      fieldCount: 0,
      merchant: null,
      spendDate: null,
      line: null,
      totalMinor: null,
      marks: [],
    });
  });

  it("leaves a stored merchant out while filling the date and total", () => {
    const filled = fillFromReceipt(
      baseInput({
        result: pret(),
        stored: {
          merchant: "Typed Cafe",
          spendDate: null,
          totalMinor: null,
          lineCount: 0,
        },
      }),
    );

    expect(filled).toMatchObject({
      outcome: "filled",
      fieldCount: 4,
      merchant: null,
      spendDate: "2026-12-08",
      totalMinor: 1_140n,
      marks: ["spend_date", "total", "vat", "category"],
    });
  });

  it.each([
    [
      "date",
      { merchant: null, spendDate: "2026-12-08", totalMinor: null, lineCount: 0 },
      ["merchant", "total", "vat", "category"],
    ],
    [
      "total",
      { merchant: null, spendDate: null, totalMinor: 1_140n, lineCount: 0 },
      ["merchant", "spend_date"],
    ],
    [
      "line",
      { merchant: null, spendDate: null, totalMinor: null, lineCount: 1 },
      ["merchant", "spend_date"],
    ],
  ] as const)("leaves a stored %s unwritten and unmarked", (_field, stored, marks) => {
    const filled = fillFromReceipt(baseInput({ result: pret(), stored }));

    expect(filled).toMatchObject({ outcome: "filled", fieldCount: marks.length, marks });
  });

  it("fills a line with no category when the offered categories lack the receipt's", () => {
    const filled = fillFromReceipt(baseInput({ result: pret({ categoryName: field("Travel") }) }));

    expect(filled).toMatchObject({
      outcome: "filled",
      fieldCount: 4,
      line: { categoryId: null, amountMinor: 1_140n },
      marks: ["merchant", "spend_date", "total", "vat"],
    });
  });

  it("stores no VAT when the receipt's rate is not a UK rate", () => {
    const filled = fillFromReceipt(baseInput({ result: pret({ vatRate: field("12.5") }) }));

    expect(filled).toMatchObject({
      line: { vatRate: "no_vat", vatMinor: 0n },
      marks: ["merchant", "spend_date", "total", "category"],
    });
  });

  it.each([
    ["20", "standard_20", 190n],
    ["20.00", "standard_20", 190n],
    ["5", "reduced_5", 54n],
    ["5.00", "reduced_5", 54n],
    ["0", "zero_rated", 0n],
    ["0.00", "zero_rated", 0n],
  ] as const)("maps the receipt's VAT rate %s to %s", (text, vatRate, vatMinor) => {
    const filled = fillFromReceipt(baseInput({ result: pret({ vatRate: field(text) }) }));

    expect(filled.line).toMatchObject({ vatRate, vatMinor });
    expect(filled.marks).toContain("vat");
  });

  it.each(["unavailable", "refused", "unreachable"] as const)(
    "fills nothing when the receipt read failed as %s",
    (reason) => {
      const filled = fillFromReceipt(baseInput({ result: { status: "failed", reason } }));

      expect(filled).toEqual({
        outcome: "failed",
        fieldCount: 0,
        merchant: null,
        spendDate: null,
        line: null,
        totalMinor: null,
        receiptTotal: null,
        foreign: null,
        marks: [],
      });
    },
  );

  it.each([
    ["an unread total", { total: UNREAD }],
    ["an unknown currency", { currency: field("XYZ") }],
    ["a low-confidence currency", { currency: field("GBP", 0.79) }],
  ] as const)("skips both total and currency for %s", (_case, overrides) => {
    const filled = fillFromReceipt(baseInput({ result: pret(overrides) }));

    expect(filled).toMatchObject({
      outcome: "filled",
      fieldCount: 2,
      line: null,
      totalMinor: null,
      receiptTotal: null,
      marks: ["merchant", "spend_date"],
    });
  });

  it("converts a euro receipt at the stored rate and marks total and currency", () => {
    const filled = fillFromReceipt(
      baseInput({
        result: eur(),
        rate: { rate: "0.8624000000", rateDate: "2026-12-08" },
      }),
    );

    expect(filled).toEqual({
      outcome: "filled",
      fieldCount: 4,
      merchant: "Hotel",
      spendDate: "2026-12-08",
      line: {
        categoryId: null,
        description: null,
        amountMinor: 15_523n,
        vatRate: "no_vat",
        vatMinor: 0n,
        originalMinor: 18_000n,
        originalCurrency: "EUR",
      },
      totalMinor: 15_523n,
      receiptTotal: { minor: 18_000n, currency: "EUR" },
      foreign: {
        currency: "EUR",
        totalMinor: 18_000n,
        rate: "0.8624000000",
        source: "ecb_daily",
        rateDate: "2026-12-08",
      },
      marks: ["merchant", "spend_date", "total", "currency"],
    });
  });

  it("keeps the receipt total and marks only the currency when no rate is stored", () => {
    const filled = fillFromReceipt(baseInput({ result: eur(), rate: null }));

    expect(filled).toEqual({
      outcome: "filled",
      fieldCount: 3,
      merchant: "Hotel",
      spendDate: "2026-12-08",
      line: null,
      totalMinor: null,
      receiptTotal: { minor: 18_000n, currency: "EUR" },
      foreign: null,
      marks: ["merchant", "spend_date", "currency"],
    });
  });
});

interface Field {
  value: string;
  confidence: number;
}

function field(value: string, confidence = 0.8): Field {
  return { value, confidence };
}

function read(overrides: Partial<ReceiptReading> = {}): ReceiptReadResult {
  return { status: "read", reading: { ...UNREAD_FIELDS, ...overrides } };
}

function pret(overrides: Partial<ReceiptReading> = {}): ReceiptReadResult {
  return read({
    merchant: field("Pret"),
    date: field("2026-12-08"),
    total: field("11.40"),
    currency: field("GBP"),
    vatRate: field("20"),
    categoryName: field("Meals"),
    ...overrides,
  });
}

function eur(overrides: Partial<ReceiptReading> = {}): ReceiptReadResult {
  return read({
    merchant: field("Hotel"),
    date: field("2026-12-08"),
    total: field("180.00"),
    currency: field("EUR"),
    ...overrides,
  });
}

function baseInput(overrides: Partial<ReceiptFillInput> = {}): ReceiptFillInput {
  return {
    result: pret(),
    today: "2026-12-18",
    companyCurrency: "GBP",
    vatRegistered: true,
    categories: [{ id: MEALS, name: "Meals" }],
    stored: { merchant: null, spendDate: null, totalMinor: null, lineCount: 0 },
    rate: null,
    ...overrides,
  };
}
