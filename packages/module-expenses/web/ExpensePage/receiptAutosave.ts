import { isUsableRate } from "@getbroccoli/web-sdk/format";

import type { AutosaveRules, Problems } from "../autosave";
import { linesSum } from "../expenseText";
import { t } from "../i18n";

import {
  type ExpenseValues,
  type ForeignDraft,
  NEW_LINE,
  touchedFields,
  valuesAfterRefetch,
} from "./expenseValues";

const MAX_PEOPLE = 1000;

/** How a receipt's fields save by themselves; `currency` is the company's. */
export function receiptAutosave(currency: string, today: string): AutosaveRules<ExpenseValues> {
  return {
    problems: (values) => ({
      ...detailProblems(values, today),
      ...lineProblems(values, values.foreign?.currency ?? currency),
      ...(values.foreign && foreignProblems(values.foreign, currency)),
    }),
    isPick: isReceiptPick,
    merge: (local, base, server) =>
      valuesAfterRefetch(local, new Set(touchedFields(base, local)), server),
  };
}

function detailProblems({ merchant, spendDate, people }: ExpenseValues, today: string): Problems {
  const count = Number(people);
  return {
    ...(merchant.trim() === "" && {
      merchant: { text: t("expense.merchantRequired"), input: merchant },
    }),
    ...((spendDate === "" || spendDate > today) && {
      spendDate: {
        text: t(spendDate === "" ? "expensePage.dateRequired" : "expense.dateInFuture"),
        input: spendDate,
      },
    }),
    ...(!(Number.isInteger(count) && count >= 1 && count <= MAX_PEOPLE) && {
      people: { text: t("expense.peopleInvalid"), input: people },
    }),
  };
}

function lineProblems({ lines, foreign }: ExpenseValues, currency: string): Problems {
  const amountInvalid = t(
    foreign ? "expense.foreign.originalInvalid" : "expensePage.amountInvalid",
  );
  return Object.assign(
    {},
    ...lines.map(({ categoryId, amount }, index) => ({
      ...(categoryId === "" && {
        [`lines.${index}.category`]: { text: t("expensePage.categoryRequired"), input: "" },
      }),
      ...(!isAmount(amount, currency) && {
        [`lines.${index}.amount`]: { text: amountInvalid, input: amount },
      }),
    })),
  ) as Problems;
}

function foreignProblems({ source, rate, charged }: ForeignDraft, currency: string): Problems {
  if (source === "ENTERED_RATE" && !isUsableRate(rate.trim())) {
    return { rate: { text: t("expense.foreign.rateInvalid"), input: rate } };
  }
  if (source === "CARD_STATEMENT" && !isAmount(charged, currency)) {
    return { chargedTotal: { text: t("expense.foreign.chargedInvalid"), input: charged } };
  }
  return {};
}

function isAmount(amount: string, currency: string): boolean {
  return linesSum([{ ...NEW_LINE, amount }], currency) !== null;
}

/** A date, currency, category or VAT rate, or a line taken away. */
function isReceiptPick(before: ExpenseValues, after: ExpenseValues): boolean {
  return (
    before.spendDate !== after.spendDate ||
    before.foreign?.currency !== after.foreign?.currency ||
    before.lines.some((line, index) => {
      const next = after.lines[index];
      return line.categoryId !== next?.categoryId || line.vatRate !== next.vatRate;
    })
  );
}
