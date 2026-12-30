import { expect, it } from "vitest";

import { type ExpenseValues, type ForeignDraft, NEW_LINE } from "./expenseValues";
import { chargedDraft, priceGap, rateDraft, rateText, savedBankRate } from "./foreignDraft";

const ECB_RATE = "0.8367000000";
const draft: ForeignDraft = { currency: "EUR", source: "ECB_DAILY", rate: "", charged: "" };
const hotel: ExpenseValues = {
  merchant: "Hotel Lyon",
  spendDate: "2026-12-23",
  description: "",
  people: "1",
  split: false,
  lines: [{ ...NEW_LINE, amount: "1000.00" }],
  foreign: draft,
};
const savedAtBankRate: ExpenseValues = {
  ...hotel,
  spendDate: "2027-01-06",
  foreign: { ...draft, rate: "0.8624", charged: "862.40" },
};

it.each(["836.7", "836.74", "836.704"])("keeps a card charge of %s as typed", (typed) => {
  expect(chargedDraft(hotel, draft, "GBP", ECB_RATE, typed)).toMatchObject({
    source: "CARD_STATEMENT",
    charged: typed,
  });
});

it.each([
  ["836.00", "1000.00", "0.8360"],
  ["836.00", "500.00", "1.6720"],
  ["", "1000.00", ""],
  ["0", "1000.00", ""],
  ["836.00", "0", ""],
])("a charge of £%s for €%s shows the rate %s", (charged, amount, rate) => {
  const values = { ...hotel, lines: [{ ...NEW_LINE, amount }] };
  const typed = { ...draft, source: "CARD_STATEMENT" as const, rate: "0.0080", charged };

  expect(rateText(values, typed, "GBP", ECB_RATE)).toBe(rate);
});

it("goes back to the bank's rate when the charge is the bank's amount", () => {
  expect(chargedDraft(hotel, draft, "GBP", ECB_RATE, "836.70").source).toBe("ECB_DAILY");
});

it.each(["0.83670", "0.836"])("keeps a rate of %s as typed", (typed) => {
  expect(rateDraft(draft, ECB_RATE, typed)).toMatchObject({ source: "ENTERED_RATE", rate: typed });
});

it("goes back to the bank's rate when the rate reads the same", () => {
  expect(rateDraft(draft, ECB_RATE, "0.8367").source).toBe("ECB_DAILY");
});

it("finds no price gap in a receipt in the company currency", () => {
  expect(priceGap({ ...hotel, foreign: null }, "GBP", null)).toBeNull();
});

it.each([
  { problem: "blank", amounts: [""], foreign: draft },
  { problem: "zero", amounts: ["0"], foreign: typedRate("") },
  { problem: "no number", amounts: ["abc"], foreign: cardCharge("") },
  { problem: "blank on the second line", amounts: ["1000.00", ""], foreign: draft },
  {
    problem: "a fraction of a yen on the second line",
    amounts: ["1", "500.50"],
    foreign: { ...draft, currency: "JPY" },
  },
])("asks for the original amount first when it is $problem", ({ amounts, foreign }) => {
  expect(priceGap(paidAbroad(amounts, foreign), "GBP", null)).toBe("AMOUNT");
});

it("says when the bank has no rate", () => {
  expect(priceGap(hotel, "GBP", null)).toBe("NO_RATE");
});

it("reports no gap while the bank's rate loads", () => {
  expect(priceGap(hotel, "GBP", undefined)).toBeNull();
});

it.each(["", "0", "abc", "10000000000"])("asks for a rate when the typed one is '%s'", (rate) => {
  expect(priceGap({ ...hotel, foreign: typedRate(rate) }, "GBP", null)).toBe("RATE");
});

it.each(["", "0", "abc"])("asks for the card charge when the typed one is '%s'", (charged) => {
  expect(priceGap({ ...hotel, foreign: cardCharge(charged) }, "GBP", null)).toBe("CHARGE");
});

it.each([
  { size: "small", spent: "200000000.01", charged: "0.01" },
  { size: "large", spent: "0.01", charged: "200000000.00" },
])("asks for the card charge when it is too $size to have a rate", ({ spent, charged }) => {
  expect(priceGap(paidAbroad([spent], cardCharge(charged)), "GBP", null)).toBe("CHARGE");
});

it.each([
  { price: "the bank's rate", foreign: draft, bankRate: ECB_RATE },
  { price: "a typed rate", foreign: typedRate("0.9"), bankRate: null },
  { price: "a card charge", foreign: cardCharge("380.00"), bankRate: null },
])("finds no price gap with $price", ({ foreign, bankRate }) => {
  expect(priceGap({ ...hotel, foreign }, "GBP", bankRate)).toBeNull();
});

it.each([
  { receipt: "¥1 + ¥500 at a typed 0.004", yen: ["1", "500"], foreign: typedRate("0.004") },
  { receipt: "¥1 at a typed 0.004", yen: ["1"], foreign: typedRate("0.004") },
  { receipt: "¥1 + ¥500 at the bank's 0.0047", yen: ["1", "500"], bankRate: "0.0047000000" },
  { receipt: "¥1 + ¥500 charged at £0.01", yen: ["1", "500"], foreign: cardCharge("0.01") },
])("finds a line under a penny in $receipt", ({ yen, foreign = draft, bankRate = null }) => {
  const values = paidAbroad(yen, { ...foreign, currency: "JPY" });

  expect(priceGap(values, "GBP", bankRate)).toBe("SMALL_ITEM");
});

it.each([
  { receipt: "¥501 at a typed 0.004", yen: ["501"], foreign: typedRate("0.004") },
  { receipt: "¥1 + ¥500 charged at £2.00", yen: ["1", "500"], foreign: cardCharge("2.00") },
  { receipt: "¥1 + ¥500 charged at £0.02", yen: ["1", "500"], foreign: cardCharge("0.02") },
])("finds no price gap when every line gets a penny in $receipt", ({ yen, foreign }) => {
  const values = paidAbroad(yen, { ...foreign, currency: "JPY" });

  expect(priceGap(values, "GBP", null)).toBeNull();
});

it.each([
  { change: "nothing", values: savedAtBankRate },
  { change: "the currency and back", values: { ...savedAtBankRate, foreign: draft } },
])("keeps the saved bank's rate after changing $change", ({ values }) => {
  expect(savedBankRate(values, savedAtBankRate)).toBe("0.8624");
});

it.each([
  { change: "date", values: { ...savedAtBankRate, spendDate: "2026-12-08" } },
  {
    change: "currency",
    values: { ...savedAtBankRate, foreign: { ...draft, currency: "USD" } },
  },
])("drops the saved bank's rate when the $change changes", ({ values }) => {
  expect(savedBankRate(values, savedAtBankRate)).toBe("");
});

it.each([
  { price: "a typed rate", foreign: { ...typedRate("0.9"), charged: "900.00" } },
  { price: "a card charge", foreign: { ...cardCharge("836.00"), rate: "0.8360" } },
  { price: "pounds", foreign: null },
])("has no saved bank's rate for a receipt saved with $price", ({ foreign }) => {
  expect(savedBankRate(hotel, { ...hotel, foreign })).toBe("");
});

function typedRate(rate: string): ForeignDraft {
  return { ...draft, source: "ENTERED_RATE", rate };
}

function cardCharge(charged: string): ForeignDraft {
  return { ...draft, source: "CARD_STATEMENT", charged };
}

function paidAbroad(amounts: string[], foreign: ForeignDraft): ExpenseValues {
  return {
    ...hotel,
    split: amounts.length > 1,
    lines: amounts.map((amount) => ({ ...NEW_LINE, amount })),
    foreign,
  };
}
