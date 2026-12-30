import { useQuery } from "@getbroccoli/web-sdk/data";

import { ExpenseExchangeRateDocument } from "../__generated__/graphql";

import type { ExpenseValues } from "./expenseValues";
import { priceGap, type PriceGap, rateText, savedBankRate } from "./foreignDraft";

/** What the form's date, currency and amounts come to in the company currency. */
export type ForeignPrice = {
  /** The bank's rate for the form's date and currency; null unless `lookup` is FOUND. */
  reference: { rate: string; rateDate: string } | null;
  /** PENDING also while there is no date or company currency to look up. */
  lookup: "PENDING" | "FAILED" | "NONE" | "FOUND";
  /** The bank's rate, the typed one, or what the card charge comes to; "" without one. */
  rateShown: string;
  gap: PriceGap | null;
  /** Whether there is a company-currency total, or none is needed. */
  priced: boolean;
};

/** Prices the form as it stands. `saved` lends its rate only while the form still matches it. */
export function useForeignPrice(
  values: ExpenseValues,
  saved: ExpenseValues,
  companyCurrency: string,
): ForeignPrice {
  const { foreign, spendDate } = values;
  const { data, error } = useQuery(ExpenseExchangeRateDocument, {
    variables: { currency: foreign?.currency ?? "", on: spendDate, into: companyCurrency },
    skip: foreign === null || !spendDate || !companyCurrency,
    // A rate can arrive after the first look, so reopening the page asks again.
    fetchPolicy: "cache-and-network",
  });
  const reference = data?.expenseExchangeRate ?? null;
  const lookup = reference ? "FOUND" : error ? "FAILED" : data ? "NONE" : "PENDING";
  const bankRate = reference?.rate ?? (lookup === "NONE" ? null : undefined);
  const gap = priceGap(values, companyCurrency, bankRate);
  return {
    reference,
    lookup,
    rateShown: foreign
      ? rateText(values, foreign, companyCurrency, reference?.rate ?? savedBankRate(values, saved))
      : "",
    gap,
    priced: gap === null && !(foreign?.source === "ECB_DAILY" && bankRate === undefined),
  };
}
