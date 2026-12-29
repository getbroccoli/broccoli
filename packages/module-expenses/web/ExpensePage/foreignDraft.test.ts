import { expect, it } from "vitest";

import { type ExpenseValues, type ForeignDraft, NEW_LINE } from "./expenseValues";
import { chargedDraft, rateDraft, rateText } from "./foreignDraft";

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
