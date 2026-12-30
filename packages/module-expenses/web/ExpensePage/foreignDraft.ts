import { isUsableRate, moneyAmountText } from "@getbroccoli/web-sdk/format";

import { companyMinor, impliedCardRate, positiveMinor, positiveMinors } from "../foreignMoney";
import { shownRate } from "../foreignText";

import type { ExpenseValues, ForeignDraft } from "./expenseValues";

/** Why a foreign draft has no total in the company currency. */
export type PriceGap = "AMOUNT" | "NO_RATE" | "RATE" | "CHARGE" | "SMALL_ITEM";

/** The draft after the rate field changes. */
export function rateDraft(
  foreign: ForeignDraft,
  referenceRate: string,
  rate: string,
): ForeignDraft {
  return {
    ...foreign,
    rate,
    // The bank's rate only when it reads the same, so the field never rewrites what is being typed.
    source: rate === shownRate(referenceRate) ? "ECB_DAILY" : "ENTERED_RATE",
    charged: "",
  };
}

/** The draft after the company-currency field changes. */
export function chargedDraft(
  values: ExpenseValues,
  foreign: ForeignDraft,
  companyCurrency: string,
  referenceRate: string | undefined,
  charged: string,
): ForeignDraft {
  const isBankAmount =
    referenceRate !== undefined &&
    charged === companyText(values, foreign.currency, companyCurrency, referenceRate);
  return {
    ...foreign,
    charged,
    source: isBankAmount ? "ECB_DAILY" : "CARD_STATEMENT",
  };
}

/** The rate the fields show: the bank's, the typed one, or what the card charge comes to now. */
export function rateText(
  values: ExpenseValues,
  foreign: ForeignDraft,
  companyCurrency: string,
  referenceRate: string | undefined,
): string {
  if (foreign.source === "CARD_STATEMENT") {
    const { charged, currency } = foreign;
    const implied = impliedCardRate(charged, amounts(values), companyCurrency, currency);
    return implied ? shownRate(implied) : "";
  }
  // The draft's own rate can be the bank's for another date, so only the one passed in counts.
  if (foreign.source === "ECB_DAILY") return referenceRate ? shownRate(referenceRate) : "";
  return foreign.rate;
}

/** The bank's rate the expense was saved at while it still prices what was saved; "" otherwise. */
export function savedBankRate(values: ExpenseValues, saved: ExpenseValues): string {
  const same =
    values.spendDate === saved.spendDate &&
    values.foreign?.currency === saved.foreign?.currency &&
    amounts(values).join() === amounts(saved).join();
  return same && saved.foreign?.source === "ECB_DAILY" ? saved.foreign.rate : "";
}

/**
 * Why the form has no company-currency total, or null when it has one or needs none. `bankRate` is
 * null when the bank has none, and undefined while that isn't known, which is no gap yet.
 */
export function priceGap(
  values: ExpenseValues,
  companyCurrency: string,
  bankRate: string | null | undefined,
): PriceGap | null {
  if (!values.foreign) return null;
  const { currency, source, rate: typedRate, charged } = values.foreign;
  const originals = amounts(values);
  if (!positiveMinors(originals, currency)) return "AMOUNT";
  if (source === "CARD_STATEMENT") {
    const implied = impliedCardRate(charged, originals, companyCurrency, currency);
    if (!implied || !isUsableRate(implied)) return "CHARGE";
    // Every line takes at least one minor unit of the charge.
    const minor = positiveMinor(charged, companyCurrency) ?? 0n;
    return minor < BigInt(originals.length) ? "SMALL_ITEM" : null;
  }
  const rate = source === "ECB_DAILY" ? bankRate : typedRate.trim();
  if (rate === undefined) return null;
  if (rate === null) return "NO_RATE";
  if (!isUsableRate(rate)) return "RATE";
  return companyMinor(originals, currency, companyCurrency, rate) === null ? "SMALL_ITEM" : null;
}

/** What the lines come to in the company currency at `rate`, as the field shows it. */
export function companyText(
  values: ExpenseValues,
  currency: string,
  companyCurrency: string,
  rate: string,
): string {
  const minor = companyMinor(amounts(values), currency, companyCurrency, rate);
  return minor === null
    ? ""
    : moneyAmountText({ minor: minor.toString(), currency: companyCurrency });
}

function amounts(values: ExpenseValues): string[] {
  return values.lines.map((line) => line.amount);
}
