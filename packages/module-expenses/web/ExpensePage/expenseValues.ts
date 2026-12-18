import { CURRENCY_MINOR_UNITS } from "@getbroccoli/web-sdk/format";

import type { ExpenseCreateInput, ExpenseVatRate } from "../__generated__/graphql";
import { linesSum, type Money } from "../expenseText";

/** One line as the form holds it: text as typed. */
export type LineValues = {
  categoryId: string;
  description: string;
  amount: string;
  vatRate: ExpenseVatRate;
};

/** An expense as the form holds it; one line shows as plain fields until it is split. */
export type ExpenseValues = {
  merchant: string;
  spendDate: string;
  description: string;
  split: boolean;
  lines: LineValues[];
};

/** A line as it starts: standard-rated, the most common UK rate. */
export const NEW_LINE: LineValues = {
  categoryId: "",
  description: "",
  amount: "",
  vatRate: "STANDARD_20",
};

type SavedExpense = {
  merchant: string | null;
  spendDate: string;
  description?: string | null;
  lines: readonly {
    category: { id: string } | null;
    description?: string | null;
    amount: Money;
    vatRate: ExpenseVatRate;
  }[];
};

/** A new expense spent today. */
export function newValues(today: string): ExpenseValues {
  return { merchant: "", spendDate: today, description: "", split: false, lines: [NEW_LINE] };
}

/** A saved expense as the form edits it. */
export function valuesOf(expense: SavedExpense): ExpenseValues {
  return {
    merchant: expense.merchant ?? "",
    spendDate: expense.spendDate,
    description: expense.description ?? "",
    split: expense.lines.length > 1,
    lines: expense.lines.map((line) => ({
      categoryId: line.category?.id ?? "",
      description: line.description ?? "",
      amount: amountText(line.amount),
      vatRate: line.vatRate,
    })),
  };
}

/** The input that saves the form, trimmed, with blank text left out. */
export function inputOf(values: ExpenseValues): ExpenseCreateInput {
  return {
    merchant: values.merchant.trim(),
    spendDate: values.spendDate,
    description: values.description.trim() || null,
    lines: values.lines.map((line) => ({
      categoryId: line.categoryId,
      description: line.description.trim() || null,
      amount: line.amount.trim(),
      vatRate: line.vatRate,
    })),
  };
}

/** Back to one line: the first line's category and rate, holding what the lines add up to. */
export function withoutSplit(values: ExpenseValues, currency: string): ExpenseValues {
  const first = values.lines[0] ?? NEW_LINE;
  const sum = linesSum(values.lines, currency);
  return {
    ...values,
    split: false,
    lines: [{ ...first, description: "", amount: sum ? amountText(sum.total) : first.amount }],
  };
}

/** Minor units as an amount to edit, such as "96.00". */
export function amountText({ minor, currency }: Money): string {
  const scale = CURRENCY_MINOR_UNITS[currency] ?? 2;
  if (scale === 0) return minor;
  const digits = minor.padStart(scale + 1, "0");
  return `${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
}
