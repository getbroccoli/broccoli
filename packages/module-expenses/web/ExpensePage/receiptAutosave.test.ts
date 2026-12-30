import { describe, expect, it } from "vitest";

import { autosaveOf, nextAutosave } from "../autosave";

import { type ExpenseValues, inputOf, NEW_LINE, valuesOf } from "./expenseValues";
import { receiptAutosave } from "./receiptAutosave";

const lunch: ExpenseValues = {
  merchant: "Pret",
  spendDate: "2026-03-02",
  description: "",
  people: "1",
  split: false,
  foreign: null,
  lines: [{ ...NEW_LINE, categoryId: "meals", amount: "12.50" }],
};
const abroad: ExpenseValues = {
  ...lunch,
  foreign: { currency: "EUR", source: "ECB_DAILY", rate: "", charged: "" },
};
const TODAY = "2026-03-05";
const rules = receiptAutosave("GBP", TODAY);
const { problems, isPick, merge } = rules;

describe("a receipt's problems", () => {
  it("has none once it is complete", () => {
    expect(problems(lunch)).toEqual({});
  });

  it.each([
    ["merchant", { merchant: " " }],
    ["spendDate", { spendDate: "" }],
    ["spendDate", { spendDate: "2026-03-06" }],
    ["people", { people: "1.5" }],
    ["people", { people: "" }],
    ["lines.0.category", { lines: [{ ...lunch.lines[0]!, categoryId: "" }] }],
    ["lines.0.amount", { lines: [{ ...lunch.lines[0]!, amount: "" }] }],
    ["lines.0.amount", { lines: [{ ...lunch.lines[0]!, amount: "0" }] }],
    ["lines.1.amount", { lines: [lunch.lines[0]!, { ...lunch.lines[0]!, amount: "1,5" }] }],
    ["rate", { foreign: { ...abroad.foreign!, source: "ENTERED_RATE" as const, rate: "x" } }],
    ["chargedTotal", { foreign: { ...abroad.foreign!, source: "CARD_STATEMENT" as const } }],
  ])("names %s when it can't be saved", (field, change) => {
    expect(Object.keys(problems({ ...lunch, ...change }))).toEqual([field]);
  });

  it("leaves the bank's rate to the server", () => {
    expect(problems(abroad)).toEqual({});
  });
});

describe("a receipt's picks", () => {
  it.each<[string, ExpenseValues]>([
    ["the date", { ...lunch, spendDate: "2026-03-01" }],
    ["a category", { ...lunch, lines: [{ ...lunch.lines[0]!, categoryId: "travel" }] }],
    ["a VAT rate", { ...lunch, lines: [{ ...lunch.lines[0]!, vatRate: "ZERO_RATED" }] }],
    ["another currency", abroad],
  ])("are %s", (_, after) => {
    expect(isPick(lunch, after)).toBe(true);
  });

  it("include removing a line", () => {
    const split = { ...lunch, split: true, lines: [lunch.lines[0]!, NEW_LINE] };

    expect(isPick(split, lunch)).toBe(true);
  });

  it.each<[string, ExpenseValues]>([
    ["the merchant", { ...lunch, merchant: "Pret A" }],
    ["an amount", { ...lunch, lines: [{ ...lunch.lines[0]!, amount: "12.5" }] }],
    ["a new blank line", { ...lunch, split: true, lines: [lunch.lines[0]!, NEW_LINE] }],
  ])("are not %s", (_, after) => {
    expect(isPick(lunch, after)).toBe(false);
  });

  it("are not a typed exchange rate", () => {
    const typed = { ...abroad, foreign: { ...abroad.foreign!, rate: "0.8" } };

    expect(isPick(abroad, typed)).toBe(false);
  });
});

describe("a category picked on an unfinished receipt", () => {
  const eur = (minor: string) => ({ minor, currency: "EUR" });
  const hotel = {
    merchant: "Hotel",
    spendDate: "2026-04-01",
    description: null,
    people: 1,
    vat: null,
    total: { minor: "36882", currency: "GBP" },
    foreign: { currency: "EUR", rate: "0.8500000000", source: "ENTERED_RATE" as const },
    lines: ["18900", "18900", "3600", "950", "1040"].map((minor) => ({
      category: { id: "travel" },
      description: null,
      amount: { minor, currency: "GBP" },
      original: eur(minor),
      vatRate: "NO_VAT" as const,
    })),
  };

  it("sends the future date and the original amounts back as they were stored", () => {
    const stored = valuesOf(hotel, "", "GBP");
    const lines = stored.lines.map((line, index) =>
      index === 2 ? { ...line, categoryId: "meals" } : line,
    );

    expect(inputOf(sentFor(stored, { ...stored, lines })!)).toEqual({
      merchant: "Hotel",
      spendDate: "2026-04-01",
      description: null,
      people: 1,
      foreign: { currency: "EUR", source: "ENTERED_RATE", rate: "0.8500" },
      lines: [
        { categoryId: "travel", description: null, vatRate: "NO_VAT", original: "189.00" },
        { categoryId: "travel", description: null, vatRate: "NO_VAT", original: "189.00" },
        { categoryId: "meals", description: null, vatRate: "NO_VAT", original: "36.00" },
        { categoryId: "travel", description: null, vatRate: "NO_VAT", original: "9.50" },
        { categoryId: "travel", description: null, vatRate: "NO_VAT", original: "10.40" },
      ],
    });
  });

  it("sends an empty date and amount as empty", () => {
    const unread = { ...hotel, spendDate: null, total: null, foreign: null, lines: [] };
    const stored = valuesOf(unread, "", "GBP");
    const picked = { ...stored, lines: [{ ...stored.lines[0]!, categoryId: "meals" }] };

    expect(inputOf(sentFor(stored, picked)!)).toMatchObject({
      spendDate: "",
      lines: [{ categoryId: "meals", amount: "" }],
    });
  });

  function sentFor(stored: ExpenseValues, values: ExpenseValues): ExpenseValues | null {
    return nextAutosave(autosaveOf(stored), { type: "changed", values }, rules).sending;
  }
});

it("keeps a merchant typed while its receipt fills the rest", () => {
  const blank = { ...lunch, merchant: "", lines: [NEW_LINE] };

  expect(merge({ ...blank, merchant: "Pret A Manger" }, blank, lunch)).toEqual({
    ...lunch,
    merchant: "Pret A Manger",
  });
});
