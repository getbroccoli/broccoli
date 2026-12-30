import {
  calendarDayOf,
  dayMonthYear,
  divideHalfAway,
  formatMoneyValue,
  parseMoneyAmount,
} from "@getbroccoli/web-sdk/format";

import type { ExpenseKind, ExpenseVatRate } from "./__generated__/graphql";
import { t } from "./i18n";
import { milesLabel } from "./mileageText";

/** Money as the API sends it: minor units as text, in a currency. */
export type Money = { minor: string; currency: string };

// shortcut: the server's VAT percentages repeated for the live sum; move both to the SDK when a
// second module needs them.
const VAT_PERCENT: Record<ExpenseVatRate, bigint> = {
  STANDARD_20: 20n,
  REDUCED_5: 5n,
  ZERO_RATED: 0n,
  NO_VAT: 0n,
};

/** The total and VAT of lines as typed, for "Lines add up to"; null while an amount is not above 0. */
export function linesSum(
  lines: readonly { amount: string; vatRate: ExpenseVatRate }[],
  currency: string,
  vatRounding: "line" | "receipt" = "line",
): { total: Money; vat: Money } | null {
  const minors = lines.map(({ amount }) => {
    const money = parseMoneyAmount(amount.trim(), currency);
    return money ? BigInt(money.minor) : null;
  });
  if (minors.some((minor) => minor === null || minor <= 0n)) return null;
  let total = 0n;
  let vat = 0n;
  lines.forEach(({ vatRate }, index) => {
    const gross = minors[index]!;
    const percent = VAT_PERCENT[vatRate];
    total += gross;
    vat += divideHalfAway(gross * percent, 100n + percent);
  });
  const first = lines[0];
  if (vatRounding === "receipt" && first && lines.every((line) => line.vatRate === first.vatRate)) {
    const percent = VAT_PERCENT[first.vatRate];
    vat = divideHalfAway(total * percent, 100n + percent);
  }
  return { total: { minor: `${total}`, currency }, vat: { minor: `${vat}`, currency } };
}

/** What amounts add up to, one subtotal per currency: "£61.10 + €8.00". Money is never converted. */
export function subtotalsText(amounts: readonly Money[]): string {
  return [...Map.groupBy(amounts, ({ currency }) => currency)]
    .map(([currency, group]) => {
      const minor = group.reduce((sum, amount) => sum + BigInt(amount.minor), 0n);
      return formatMoneyValue({ minor: `${minor}`, currency });
    })
    .join(" + ");
}

/** A claim's money: what was submitted, and once decided what was rejected and is to pay, or was paid. */
export function claimMoney(claim: { status: string; submittedTotal: Money; total: Money }): {
  submitted: Money;
  rejected?: Money;
  toPay?: Money;
  paid?: Money;
} {
  const { submittedTotal, total } = claim;
  if (!["TO_PAY", "CLOSED", "PAID"].includes(claim.status)) return { submitted: submittedTotal };
  const rejectedMinor = BigInt(submittedTotal.minor) - BigInt(total.minor);
  return {
    submitted: submittedTotal,
    ...(rejectedMinor === 0n
      ? {}
      : { rejected: { minor: `${rejectedMinor}`, currency: total.currency } }),
    ...(claim.status === "PAID" ? { paid: total } : { toPay: total }),
  };
}

/** An expense's categories, each once, in line order. A mileage line has no category. */
export function categoryText(lines: readonly { category: { name: string } | null }[]): string {
  return [...new Set(lines.map(({ category }) => category?.name ?? t("expenses.mileage")))].join(
    ", ",
  );
}

/** How often a list or an open expense refreshes while a receipt is still being read. */
export const RECEIPT_POLL_MS = 3000;

/** A receipt's merchant, "Reading receipt…" while that is still unknown, "Receipt draft" once read without one, "Mileage · 38 miles to York" or "Per diem · Client visit". */
export function expenseName(row: {
  kind: ExpenseKind;
  merchant: string | null;
  description: string | null;
  mileage: { miles: string; destination: string; returnJourney: boolean } | null;
  readingReceipt?: boolean;
}): string {
  if (row.kind === "PER_DIEM") {
    return row.description
      ? t("perDiem.title", { description: row.description })
      : t("perDiem.new");
  }
  if (row.readingReceipt && row.merchant === null) return t("expenses.readingReceipt");
  if (row.merchant !== null) return row.merchant;
  if (!row.mileage) {
    // A saved expense by hand always has a merchant, so a receipt without one is still a draft.
    return row.kind === "RECEIPT" ? t("newExpense.receiptDraft") : t("expenses.column.expense");
  }
  const { miles, destination, returnJourney } = row.mileage;
  return t(returnJourney ? "expenses.mileageReturnName" : "expenses.mileageName", {
    miles: milesLabel(miles),
    destination,
  });
}

/** Categories on a list row. Mileage and per diem have none; a receipt skips a line that has none yet. */
export function expenseCategories(row: {
  kind: ExpenseKind;
  lines: readonly { category: { name: string } | null }[];
}): string {
  if (row.kind === "MILEAGE") return categoryText(row.lines);
  if (row.kind === "PER_DIEM") return t("perDiem.new");
  const names = row.lines.flatMap(({ category }) => (category ? [category.name] : []));
  return [...new Set(names)].join(", ");
}

/** The London day an expense was spent, or the day it was created when it has no spend date yet. */
export function expenseDay(spendDate: string | null, createdAt: string): string {
  return dayMonthYear(spendDate ?? londonDay(createdAt));
}

/** The warning when a receipt's total and the expense total differ, in the same currency. */
export function receiptMismatchText(receipt: Money | null, total: Money | null): string | null {
  if (!receipt || !total || receipt.currency !== total.currency || receipt.minor === total.minor) {
    return null;
  }
  return t("expense.receiptMismatch", {
    receipt: formatMoneyValue(receipt),
    total: formatMoneyValue(total),
  });
}

/** A claim's title, or "Claim of 9 Dec 2026" without one. */
export function claimTitle(claim: { title?: string | null; submittedAt: string }): string {
  return claim.title ?? t("expenses.claimOf", { date: submittedDay(claim.submittedAt) });
}

/** The London day a claim was submitted, such as "9 Dec 2026"; the company is in the UK. */
export function submittedDay(submittedAt: string): string {
  return dayMonthYear(londonDay(submittedAt));
}

function londonDay(instant: string): string {
  return calendarDayOf(new Date(instant), "Europe/London");
}

/**
 * An empty expenses list's text; "every expense is claimed" only to someone who has expenses, and
 * neither to someone acting as the person, who can't see or add unclaimed ones.
 */
export function emptyExpensesText({
  showAll,
  hasExpenses,
  canRecord,
}: {
  showAll: boolean;
  hasExpenses: boolean;
  canRecord: boolean;
}): string {
  if (!canRecord) return t("expenses.emptyToShow");
  return !showAll && hasExpenses ? t("expenses.emptyNotClaimed") : t("expenses.empty");
}

type SaveFailure = { message: string; fields?: readonly { field: string; code: string }[] };

/** Only an invalid date pair calls for marking the empty trip dates. */
export function invalidPerDiemTimes(error: SaveFailure | null | undefined): boolean {
  return error?.fields?.some(({ field, code }) => invalidTripTime(field, code)) ?? false;
}

/** Why a save failed: the refused fields this form explains, else the error's message. */
export function saveFailureText(error: SaveFailure | null | undefined): string | undefined {
  if (!error) return undefined;
  const explained = new Set(
    (error.fields ?? []).flatMap(({ field, code }) => fieldText(field, code)),
  );
  return explained.size > 0 ? [...explained].join(" ") : error.message;
}

/** What a refused save says of each field, under the field's name in the form. */
export function fieldFailureTexts({ message, fields }: SaveFailure): Record<string, string> {
  return Object.fromEntries(
    (fields ?? []).map(({ field, code }) => [
      field.replace(/\.original$/, ".amount"),
      fieldText(field, code)[0] ?? message,
    ]),
  );
}

/** Why a mileage or per diem quote failed: the refused fields the API sends in `fieldErrors`, else the error's message. */
export function quoteFailureText(error: {
  message: string;
  errors?: readonly { extensions?: { fieldErrors?: unknown } }[];
}): string {
  return saveFailureText({ message: error.message, fields: refusedFields(error) }) ?? error.message;
}

/** The refused fields an API error sends in `fieldErrors`. */
export function refusedFields(error: {
  errors?: readonly { extensions?: { fieldErrors?: unknown } }[];
}): { field: string; code: string }[] {
  return (error.errors ?? [])
    .flatMap(({ extensions }) =>
      Array.isArray(extensions?.fieldErrors) ? (extensions.fieldErrors as unknown[]) : [],
    )
    .filter(isRefusedField);
}

function isRefusedField(value: unknown): value is { field: string; code: string } {
  const { field, code } = (value ?? {}) as { field?: unknown; code?: unknown };
  return typeof field === "string" && typeof code === "string";
}

function fieldText(field: string, code: string): string[] {
  const perDiem = perDiemFieldText(field, code);
  if (perDiem) return [perDiem];
  if (field === "spendDate" && code === "in_future") return [t("expense.dateInFuture")];
  if (field === "spendDate" && code === "rates") return [t("mileage.noRates")];
  if (field === "origin" && code === "required") return [t("mileage.originRequired")];
  if (field === "destination" && code === "required") return [t("mileage.destinationRequired")];
  if (
    code === "too_long" &&
    (field === "origin" ||
      field === "destination" ||
      field === "purpose" ||
      field === "description")
  ) {
    return [t("mileage.tooLong")];
  }
  if (field === "miles" && code === "invalid") return [t("mileage.milesInvalid")];
  if (field === "miles" && code === "amount") return [t("mileage.milesAmount")];
  if (field === "people") return [t("expense.peopleInvalid")];
  if (field === "passengers") return [t("mileage.passengersInvalid")];
  if (field === "rate" && code === "unavailable") return [t("expense.foreign.noRate")];
  if (field === "rate") return [t("expense.foreign.rateInvalid")];
  if (field === "chargedTotal") return [t("expense.foreign.chargedInvalid")];
  if (field === "claimIds" && code === "too_many") return [t("management.tooManyPaid")];
  if (field === "expenseIds" && code === "too_many") return [t("expenses.claim.tooMany")];
  if (/^lines\.\d+\.amount$/.test(field)) return [t("expense.linesInvalid")];
  if (/^lines\.\d+\.original$/.test(field)) return [t("expense.foreign.originalInvalid")];
  if (field === "receiptRequiredAbove") return [t("settings.expenses.options.receiptInvalid")];
  if (field === "merchant" && code === "required") return [t("expense.merchantRequired")];
  if (field === "maxSpendAgeDays") return [t("settings.expenses.options.ageInvalid")];
  return [];
}

function invalidTripTime(field: string, code: string): boolean {
  return (field === "leaveAt" || field === "returnAt") && code === "invalid";
}

function perDiemFieldText(field: string, code: string): string | null {
  if (invalidTripTime(field, code)) return t("perDiem.timesInvalid");
  if ((field === "leaveAt" || field === "returnAt") && code === "in_future") {
    return t("perDiem.inFuture");
  }
  if (field === "returnAt" && code === "before_leave") return t("perDiem.beforeLeave");
  if (field === "returnAt" && code === "too_long") return t("perDiem.tooLong");
  if (field === "returnAt" && code === "amount") return t("perDiem.paysNothing");
  if (field === "leaveAt" && code === "rate") return t("perDiem.noRate");
  if (field === "placeId") return t("perDiem.placeInvalid");
  // The browser refuses anything that is no amount, so the server only refuses its upper limit.
  if (field.endsWith("Minor")) return t("settings.perDiem.tooHigh");
  return null;
}
