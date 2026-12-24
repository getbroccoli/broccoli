import { companyMinor, impliedCardRate } from "../foreignMoney";
import { shownRate } from "../foreignText";

import { amountText, type ExpenseValues, type ForeignDraft } from "./expenseValues";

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
  const implied = impliedCardRate(charged, amounts(values), companyCurrency, foreign.currency);
  const isBankAmount =
    referenceRate !== undefined &&
    charged === companyText(values, foreign.currency, companyCurrency, referenceRate);
  return {
    ...foreign,
    charged,
    rate: implied ? shownRate(implied) : charged.trim() === "" ? "" : foreign.rate,
    source: isBankAmount ? "ECB_DAILY" : "CARD_STATEMENT",
  };
}

/** What the lines come to in the company currency at `rate`, as the field shows it. */
export function companyText(
  values: ExpenseValues,
  currency: string,
  companyCurrency: string,
  rate: string,
): string {
  const minor = companyMinor(amounts(values), currency, companyCurrency, rate);
  return minor === null ? "" : amountText({ minor: minor.toString(), currency: companyCurrency });
}

function amounts(values: ExpenseValues): string[] {
  return values.lines.map((line) => line.amount);
}
