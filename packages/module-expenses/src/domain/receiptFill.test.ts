import { describe, expect, it } from "vitest";

import { addDays, todayInLondon } from "@getbroccoli/sdk/dates";
import type { ReceiptReadResult, ReceiptReading } from "@getbroccoli/sdk/files";

import { fillFromReceipt, type ReceiptFillInput } from "./receiptFill";

const MEALS = "019b0000-0000-7000-8000-000000000001";
const AFTER_TODAY = addDays(todayInLondon(), 7);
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
  it("keeps all six lines of an online order and reconciles the printed VAT", () => {
    const filled = fillFromReceipt(baseInput({ result: onlineOrder() }));

    expect(filled.description).toBe("204-5550123-0000");
    expect(filled.lines.map((line) => [line.description, line.amountMinor])).toEqual([
      ["USB-C hub, 7 ports", 3499n],
      ["Wireless mouse", 3198n],
      ["Laptop stand, aluminium", 2750n],
      ["HDMI cable 2 m", 1797n],
      ["Desk cable tidy", 899n],
      ["Delivery", 399n],
    ]);
    expect(filled.lines.reduce((total, line) => total + line.vatMinor, 0n)).toBe(2090n);
    expect(filled.totalMinor).toBe(12542n);
  });

  it("converts each item before adding up the reimbursement", () => {
    const filled = fillFromReceipt(
      baseInput({
        result: onlineOrder(),
        companyCurrency: "EUR",
        rate: { rate: "1.1975", rateDate: "2026-12-11" },
      }),
    );

    expect(filled.totalMinor).toBe(15020n);
    expect(filled.foreign?.totalMinor).toBe(12542n);
    expect(filled.lines[5]).toMatchObject({
      originalMinor: 399n,
      originalCurrency: "GBP",
      amountMinor: 478n,
    });
  });

  it.each([
    ["low confidence", 0.79, "10.00", "1.40", "Tea"],
    ["one penny missing", 1, "10.00", "1.39", "Tea"],
    ["a negative adjustment", 1, "12.40", "-1.00", "Discount"],
    ["an empty label", 1, "10.00", "1.40", " "],
    ["an invalid amount", 1, "10.00", "?", "Tea"],
  ] as const)("keeps one total for %s", (_case, confidence, first, amount, description) => {
    const items = {
      confidence,
      value: [
        { description: "Food", amount: first },
        { description, amount },
      ],
    };
    const filled = fillFromReceipt(baseInput({ result: pret({ items }) }));

    expect(filled.lines).toMatchObject([{ description: null, amountMinor: 1140n }]);
  });

  it("keeps the paid items when the receipt lists free delivery", () => {
    const items = {
      confidence: 1,
      value: [
        { description: "Food", amount: "10.00" },
        { description: "Tea", amount: "1.40" },
        { description: "Delivery", amount: "0.00" },
      ],
    };

    const filled = fillFromReceipt(baseInput({ result: pret({ items }) }));

    expect(filled.lines).toMatchObject([
      { description: "Food", amountMinor: 1000n },
      { description: "Tea", amountMinor: 140n },
    ]);
  });

  it("keeps one total when the receipt has more lines than the editor accepts", () => {
    const items = {
      confidence: 1,
      value: Array.from({ length: 60 }, () => ({ description: "Tea", amount: "0.19" })),
    };

    expect(fillFromReceipt(baseInput({ result: pret({ items }) })).lines).toMatchObject([
      { description: null, amountMinor: 1140n },
    ]);
  });

  it("offers Other on split items without a suggested category when it is active", () => {
    const filled = fillFromReceipt(
      baseInput({
        result: onlineOrder(),
        categories: [
          { id: "other", name: "Other" },
          { id: "post", name: "Delivery" },
        ],
      }),
    );

    expect(filled.lines.map((line) => line.categoryId)).toEqual([
      "other",
      "other",
      "other",
      "other",
      "other",
      "post",
    ]);
  });

  it("leaves a typed description in place of the receipt number", () => {
    const input = baseInput({ result: onlineOrder() });
    input.stored.description = "For the team";

    expect(fillFromReceipt(input).description).toBeNull();
  });

  it("does not apply a VAT rate that contradicts the printed tax amount", () => {
    const filled = fillFromReceipt(baseInput({ result: pret({ vatAmount: field("1.20") }) }));

    expect(filled.lines[0]).toMatchObject({ vatRate: "no_vat", vatMinor: 0n });
  });

  it("suggests the matching active category per item and otherwise uses the receipt category", () => {
    const items = {
      confidence: 1,
      value: [
        { description: "Tea", amount: "10" },
        { description: "delivery", amount: "1.40" },
      ],
    };
    const filled = fillFromReceipt(
      baseInput({
        result: pret({ items }),
        categories: [
          { id: MEALS, name: "Meals" },
          { id: "post", name: "Delivery" },
        ],
      }),
    );

    expect(filled.lines.map((line) => line.categoryId)).toEqual([MEALS, "post"]);
  });

  it("fills no VAT for a company that is not VAT registered", () => {
    const filled = fillFromReceipt(baseInput({ vatRegistered: false }));

    expect(filled.lines[0]).toMatchObject({ amountMinor: 1_140n, vatRate: "no_vat", vatMinor: 0n });
    expect(filled.marks).toEqual(["merchant", "spend_date", "total", "category"]);
  });

  it("fills merchant, date, total, VAT and category from a Pret receipt", () => {
    expect(fillFromReceipt(baseInput({ result: pret() }))).toEqual({
      outcome: "filled",
      fieldCount: 5,
      merchant: "Pret",
      description: null,
      spendDate: "2026-12-08",
      lines: [
        {
          categoryId: MEALS,
          description: null,
          amountMinor: 1_140n,
          vatRate: "standard_20",
          vatMinor: 190n,
          originalMinor: null,
          originalCurrency: null,
        },
      ],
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

  it.each([
    ["a past date", "2026-12-08"],
    ["a date after today", AFTER_TODAY],
  ])("converts every item of a receipt printed with %s", (_case, date) => {
    const filled = fillFromReceipt(
      baseInput({
        result: hotelStay({ date: field(date) }),
        rate: { rate: "0.8624000000", rateDate: "2026-12-08" },
      }),
    );

    expect(filled).toMatchObject({
      spendDate: date,
      totalMinor: 37_419n,
      foreign: { totalMinor: 43_390n, rateDate: "2026-12-08" },
      marks: ["merchant", "spend_date", "total", "currency", "description"],
    });
    expect(filled.lines.map((line) => [line.description, line.amountMinor])).toEqual([
      ["Room", 16_299n],
      ["Room", 16_299n],
      ["Breakfast", 3_105n],
      ["Minibar", 819n],
      ["City tax", 897n],
    ]);
  });

  it.each([
    ["a past date", "2026-12-08"],
    ["a date after today", AFTER_TODAY],
  ])("keeps %s and every item in euros when no rate is stored", (_case, date) => {
    const filled = fillFromReceipt(
      baseInput({ result: hotelStay({ date: field(date) }), rate: null }),
    );

    expect(filled).toMatchObject({
      spendDate: date,
      receiptTotal: { minor: 43_390n, currency: "EUR" },
      totalMinor: null,
      foreign: null,
      marks: ["merchant", "spend_date", "total", "currency", "description"],
    });
    expect(filled.lines).toEqual([
      waitingLine("Room", 18_900n),
      waitingLine("Room", 18_900n),
      waitingLine("Breakfast", 3_600n),
      waitingLine("Minibar", 950n),
      waitingLine("City tax", 1_040n),
    ]);
  });

  it.each([
    ["were not read", UNREAD],
    [
      "do not add up to the total",
      {
        confidence: 0.99,
        value: [
          { description: "Room", amount: "189.00" },
          { description: "Breakfast", amount: "36.00" },
        ],
      },
    ],
  ])("keeps one line in euros without a rate when the items %s", (_case, items) => {
    const filled = fillFromReceipt(
      baseInput({ result: hotelStay({ date: field("2026-12-08"), items }), rate: null }),
    );

    expect(filled.lines).toEqual([waitingLine(null, 43_390n)]);
  });

  it("works out no VAT in pounds for a foreign receipt without a rate", () => {
    const filled = fillFromReceipt(
      baseInput({ result: hotelStay({ vatRate: field("20") }), rate: null }),
    );

    expect(filled.lines.map((line) => [line.amountMinor, line.vatMinor])).toEqual(
      Array.from({ length: 5 }, () => [null, 0n]),
    );
  });

  it.each([
    ["the calendar does not have", field("2026-02-31", 0.99)],
    ["after today that was read below the confidence threshold", field(AFTER_TODAY, 0.79)],
  ])("skips a spend date %s", (_case, date) => {
    const filled = fillFromReceipt(baseInput({ result: pret({ date }) }));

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
          description: null,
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
      lines: [],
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
          description: null,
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
      {
        merchant: null,
        description: null,
        spendDate: "2026-12-08",
        totalMinor: null,
        lineCount: 0,
      },
      ["merchant", "total", "vat", "category"],
    ],
    [
      "total",
      { merchant: null, description: null, spendDate: null, totalMinor: 1_140n, lineCount: 0 },
      ["merchant", "spend_date"],
    ],
    [
      "line",
      { merchant: null, description: null, spendDate: null, totalMinor: null, lineCount: 1 },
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
      lines: [{ categoryId: null, amountMinor: 1_140n }],
      marks: ["merchant", "spend_date", "total", "vat"],
    });
  });

  it("stores no VAT when the receipt's rate is not a UK rate", () => {
    const filled = fillFromReceipt(baseInput({ result: pret({ vatRate: field("12.5") }) }));

    expect(filled).toMatchObject({
      lines: [{ vatRate: "no_vat", vatMinor: 0n }],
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

    expect(filled.lines[0]).toMatchObject({ vatRate, vatMinor });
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
        description: null,
        spendDate: null,
        lines: [],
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
      lines: [],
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
      description: null,
      spendDate: "2026-12-08",
      lines: [
        {
          categoryId: null,
          description: null,
          amountMinor: 15_523n,
          vatRate: "no_vat",
          vatMinor: 0n,
          originalMinor: 18_000n,
          originalCurrency: "EUR",
        },
      ],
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

  it("keeps a receipt without items as one line in euros when no rate is stored", () => {
    const filled = fillFromReceipt(baseInput({ result: eur(), rate: null }));

    expect(filled).toEqual({
      outcome: "filled",
      fieldCount: 4,
      merchant: "Hotel",
      description: null,
      spendDate: "2026-12-08",
      lines: [waitingLine(null, 18_000n)],
      totalMinor: null,
      receiptTotal: { minor: 18_000n, currency: "EUR" },
      foreign: null,
      marks: ["merchant", "spend_date", "total", "currency"],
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

function hotelStay(overrides: Partial<ReceiptReading> = {}): ReceiptReadResult {
  return read({
    merchant: field("Hotel Exemple"),
    receiptNumber: field("FOLIO-1001"),
    total: field("433.90"),
    currency: field("EUR"),
    items: {
      confidence: 0.99,
      value: [
        { description: "Room", amount: "189.00" },
        { description: "Room", amount: "189.00" },
        { description: "Breakfast", amount: "36.00" },
        { description: "Minibar", amount: "9.50" },
        { description: "City tax", amount: "10.40" },
      ],
    },
    ...overrides,
  });
}

/** A euro line with no pound amount yet. */
function waitingLine(description: string | null, originalMinor: bigint) {
  return {
    categoryId: null,
    description,
    amountMinor: null,
    vatRate: "no_vat",
    vatMinor: 0n,
    originalMinor,
    originalCurrency: "EUR",
  };
}

function baseInput(overrides: Partial<ReceiptFillInput> = {}): ReceiptFillInput {
  return {
    result: pret(),
    companyCurrency: "GBP",
    vatRegistered: true,
    categories: [{ id: MEALS, name: "Meals" }],
    stored: { merchant: null, description: null, spendDate: null, totalMinor: null, lineCount: 0 },
    rate: null,
    mayWait: true,
    ...overrides,
  };
}

function onlineOrder() {
  return read({
    merchant: field("Parcelbox UK Ltd"),
    receiptNumber: field("204-5550123-0000"),
    date: field("2026-12-12"),
    currency: field("GBP"),
    total: field("125.42"),
    vatRate: field("20"),
    vatAmount: field("20.90"),
    items: {
      confidence: 0.95,
      value: [
        { description: "USB-C hub, 7 ports", amount: "34.99" },
        { description: "Wireless mouse", amount: "31.98" },
        { description: "Laptop stand, aluminium", amount: "27.50" },
        { description: "HDMI cable 2 m", amount: "17.97" },
        { description: "Desk cable tidy", amount: "8.99" },
        { description: "Delivery", amount: "3.99" },
      ],
    },
  });
}
