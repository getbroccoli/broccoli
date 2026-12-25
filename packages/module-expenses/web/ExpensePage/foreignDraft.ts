import { moneyAmountText } from "@getbroccoli/web-sdk/format";

import { companyMinor, impliedCardRate } from "../foreignMoney";
import { shownRate } from "../foreignText";

import type { ExpenseValues, ForeignDraft } from "./expenseValues";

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
  return foreign.source === "ECB_DAILY" && referenceRate ? shownRate(referenceRate) : foreign.rate;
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
