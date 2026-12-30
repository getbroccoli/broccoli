import { formatMoneyValue, moneyAmountText } from "@getbroccoli/web-sdk/format";
import { companyToday } from "@getbroccoli/web-sdk/terms";

import { linesSum } from "../expenseText";
import { companyMinor } from "../foreignMoney";
import { t } from "../i18n";

import type { ExpenseValues } from "./expenseValues";
import type { ForeignPrice } from "./useForeignPrice";

/** What stops a claim of the form as it stands, or null. `waiting`: it can be saved without a rate. */
export function claimBlockText(
  values: ExpenseValues,
  price: ForeignPrice,
  companyCurrency: string,
  waiting: boolean,
): string | null {
  if (!values.spendDate) return t("expense.dateRequired");
  if (values.spendDate > companyToday()) return t("expense.dateAfterToday");
  switch (price.gap) {
    case "AMOUNT":
      return t("expense.foreign.originalInvalid");
    case "NO_RATE": {
      const needsRate = t("expense.foreign.claimNeedsRate");
      return waiting ? `${needsRate} ${t("expense.foreign.saveWithoutRate")}` : needsRate;
    }
    case "RATE":
      return t("expense.foreign.rateInvalid");
    case "CHARGE":
      return t("expense.foreign.chargedInvalid");
    case "SMALL_ITEM":
      return smallItemText(values, price.rateShown, companyCurrency);
    case null:
      return !price.priced && price.lookup === "FAILED" ? t("expense.foreign.rateFailed") : null;
  }
}

/** What to do when an item comes to less than the company currency can hold. */
export function smallItemText(
  values: ExpenseValues,
  rate: string,
  companyCurrency: string,
): string {
  if (values.foreign?.source === "CARD_STATEMENT") {
    const least = formatMoneyValue({ minor: "1", currency: companyCurrency });
    return t("expense.foreign.smallCharge", { least });
  }
  const nothing = formatMoneyValue({ minor: "0", currency: companyCurrency });
  return oneTotalHelps(values, rate, companyCurrency)
    ? t("expense.foreign.smallItem", { nothing })
    : t("expense.foreign.smallTotal", { nothing });
}

function oneTotalHelps(values: ExpenseValues, rate: string, companyCurrency: string): boolean {
  const currency = values.foreign?.currency;
  const sum = values.split && currency ? linesSum(values.lines, currency) : null;
  if (!sum || !currency) return false;
  return companyMinor([moneyAmountText(sum.total)], currency, companyCurrency, rate) !== null;
}
