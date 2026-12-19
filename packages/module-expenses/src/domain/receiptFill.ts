import type { ReceiptField, ReceiptReadResult, ReceiptReading } from "@getbroccoli/sdk/files";
import { CURRENCY_MINOR_UNITS, parseCurrencyCode, parseMoneyAmount } from "@getbroccoli/sdk/money";

import { type VatRate, vatInside } from "./expenseLines";
import { convertMinor } from "./foreignAmount";

/** A field a receipt reading may write. The client never sends these. */
export const RECEIPT_MARKS = [
  "merchant",
  "spend_date",
  "total",
  "vat",
  "category",
  "currency",
] as const;

export type ReceiptMark = (typeof RECEIPT_MARKS)[number];

/** One category a reading may name, still active. */
export interface ReceiptCategory {
  id: string;
  name: string;
}

/** What is already stored, so a reading never overwrites it. */
export interface StoredReceipt {
  merchant: string | null;
  spendDate: string | null;
  totalMinor: bigint | null;
  lineCount: number;
}

/** The ECB rate for a foreign receipt, when one is stored. */
export interface ReceiptRate {
  rate: string;
  rateDate: string;
}

/** Everything a reading needs, with no I/O of its own. */
export interface ReceiptFillInput {
  result: ReceiptReadResult;
  today: string;
  companyCurrency: string;
  categories: readonly ReceiptCategory[];
  stored: StoredReceipt;
  rate: ReceiptRate | null;
}

/** One receipt line a reading would store. Description stays empty. */
export interface ReceiptFillLine {
  categoryId: string | null;
  description: null;
  amountMinor: bigint;
  vatRate: VatRate;
  vatMinor: bigint;
  originalMinor: bigint | null;
  originalCurrency: string | null;
}

/** The fields a reading writes. Null means leave the stored value alone. */
export interface ReceiptFill {
  outcome: "failed" | "ignored" | "filled";
  fieldCount: number;
  merchant: string | null;
  spendDate: string | null;
  line: ReceiptFillLine | null;
  totalMinor: bigint | null;
  receiptTotal: { minor: bigint; currency: string } | null;
  foreign: {
    currency: string;
    totalMinor: bigint;
    rate: string;
    source: "ecb_daily";
    rateDate: string;
  } | null;
  marks: ReceiptMark[];
}

const CONFIDENCE = 0.8;
const MAX_MERCHANT = 200;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const VAT_BY_TEXT: Record<string, VatRate> = {
  "20": "standard_20",
  "20.00": "standard_20",
  "5": "reduced_5",
  "5.00": "reduced_5",
  "0": "zero_rated",
  "0.00": "zero_rated",
};

/** Turns a receipt reading into the empty fields it may fill. Failed readings fill nothing. */
export function fillFromReceipt(input: ReceiptFillInput): ReceiptFill {
  if (input.result.status === "failed") return blank("failed");
  const written = writtenFields(input, input.result.reading);
  const marks = marksOf(written);
  return {
    outcome: marks.length === 0 ? "ignored" : "filled",
    fieldCount: marks.length,
    merchant: written.merchant,
    spendDate: written.spendDate,
    line: written.line,
    totalMinor: written.totalMinor,
    receiptTotal: written.receiptTotal,
    foreign: written.foreign,
    marks,
  };
}

interface Written {
  merchant: string | null;
  spendDate: string | null;
  line: ReceiptFillLine | null;
  totalMinor: bigint | null;
  receiptTotal: { minor: bigint; currency: string } | null;
  foreign: ReceiptFill["foreign"];
  markVat: boolean;
  markCategory: boolean;
  markCurrency: boolean;
}

function writtenFields(input: ReceiptFillInput, reading: ReceiptReading): Written {
  return {
    merchant: merchantOf(confident(reading.merchant), input.stored.merchant),
    spendDate: dateOf(confident(reading.date), input.stored.spendDate, input.today),
    ...moneyOf(input, reading),
  };
}

function moneyOf(
  input: ReceiptFillInput,
  reading: ReceiptReading,
): Omit<Written, "merchant" | "spendDate"> {
  if (moneyBlocked(input.stored)) return noMoney();
  const code = currencyOf(reading.currency);
  const text = confident(reading.total)?.trim() ?? "";
  const amount = code ? parseMoneyAmount(text, code) : null;
  if (!code || !amount || amount.minor <= 0n) return noMoney();
  const receiptTotal = { minor: amount.minor, currency: code };
  if (code === input.companyCurrency)
    return domesticMoney(input, reading, amount.minor, receiptTotal);
  return foreignMoney(input, reading, code, amount.minor, receiptTotal);
}

function domesticMoney(
  input: ReceiptFillInput,
  reading: ReceiptReading,
  amountMinor: bigint,
  receiptTotal: { minor: bigint; currency: string },
): Omit<Written, "merchant" | "spendDate"> {
  const priced = pricedLine(reading, input.categories, amountMinor, null, null);
  return {
    ...priced,
    totalMinor: amountMinor,
    receiptTotal,
    foreign: null,
    markCurrency: false,
  };
}

function foreignMoney(
  input: ReceiptFillInput,
  reading: ReceiptReading,
  code: string,
  amountMinor: bigint,
  receiptTotal: { minor: bigint; currency: string },
): Omit<Written, "merchant" | "spendDate"> {
  if (!input.rate) return { ...noMoney(), receiptTotal, markCurrency: true };
  const companyMinor = convertMinor(
    amountMinor,
    input.rate.rate,
    scaleOf(code),
    scaleOf(input.companyCurrency),
  );
  if (companyMinor <= 0n) return { ...noMoney(), receiptTotal, markCurrency: true };
  const priced = pricedLine(reading, input.categories, companyMinor, amountMinor, code);
  return {
    ...priced,
    totalMinor: companyMinor,
    receiptTotal,
    foreign: {
      currency: code,
      totalMinor: amountMinor,
      rate: input.rate.rate,
      source: "ecb_daily",
      rateDate: input.rate.rateDate,
    },
    markCurrency: true,
  };
}

function pricedLine(
  reading: ReceiptReading,
  categories: readonly ReceiptCategory[],
  amountMinor: bigint,
  originalMinor: bigint | null,
  originalCurrency: string | null,
): Pick<Written, "line" | "markVat" | "markCategory"> {
  const vat = vatOf(reading.vatRate, amountMinor);
  const category = categoryOf(reading.categoryName, categories);
  return {
    line: {
      categoryId: category.id,
      description: null,
      amountMinor,
      vatRate: vat.rate,
      vatMinor: vat.minor,
      originalMinor,
      originalCurrency,
    },
    markVat: vat.marked,
    markCategory: category.marked,
  };
}

function marksOf(written: Written): ReceiptMark[] {
  const marks: ReceiptMark[] = [];
  if (written.merchant !== null) marks.push("merchant");
  if (written.spendDate !== null) marks.push("spend_date");
  if (written.totalMinor !== null) marks.push("total");
  if (written.markVat) marks.push("vat");
  if (written.markCategory) marks.push("category");
  if (written.markCurrency) marks.push("currency");
  return marks;
}

function merchantOf(value: string | null, stored: string | null): string | null {
  if (stored !== null || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length >= 1 && trimmed.length <= MAX_MERCHANT ? trimmed : null;
}

function dateOf(value: string | null, stored: string | null, today: string): string | null {
  if (stored !== null || value === null) return null;
  return receiptDate({ value, confidence: CONFIDENCE }, today);
}

/** A confident real calendar day on or before `today`. An impossible day such as 31 February is refused. */
export function receiptDate(field: ReceiptField, today: string): string | null {
  if ("unread" in field || field.confidence < CONFIDENCE) return null;
  if (!ISO_DATE.test(field.value) || !realDate(field.value) || field.value > today) return null;
  return field.value;
}

function vatOf(
  field: ReceiptField,
  amountMinor: bigint,
): { rate: VatRate; minor: bigint; marked: boolean } {
  const rate = VAT_BY_TEXT[confident(field)?.trim() ?? ""];
  if (!rate) return { rate: "no_vat", minor: 0n, marked: false };
  return { rate, minor: vatInside(amountMinor, rate), marked: true };
}

function categoryOf(
  field: ReceiptField,
  categories: readonly ReceiptCategory[],
): { id: string | null; marked: boolean } {
  const name = confident(field);
  const found = name === null ? undefined : categories.find((category) => category.name === name);
  return found ? { id: found.id, marked: true } : { id: null, marked: false };
}

function currencyOf(field: ReceiptField): string | null {
  const text = confident(field)?.trim();
  return text ? parseCurrencyCode(text) : null;
}

function confident(field: ReceiptField): string | null {
  if ("unread" in field || field.confidence < CONFIDENCE) return null;
  return field.value;
}

function moneyBlocked(stored: StoredReceipt): boolean {
  return stored.totalMinor !== null || stored.lineCount > 0;
}

function noMoney(): Omit<Written, "merchant" | "spendDate"> {
  return {
    line: null,
    totalMinor: null,
    receiptTotal: null,
    foreign: null,
    markVat: false,
    markCategory: false,
    markCurrency: false,
  };
}

function blank(outcome: ReceiptFill["outcome"]): ReceiptFill {
  return {
    outcome,
    fieldCount: 0,
    merchant: null,
    spendDate: null,
    line: null,
    totalMinor: null,
    receiptTotal: null,
    foreign: null,
    marks: [],
  };
}

function realDate(text: string): boolean {
  const [year, month, day] = text.split("-").map(Number);
  if (!year || !month || !day) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function scaleOf(currency: string): number {
  return CURRENCY_MINOR_UNITS[currency] ?? 2;
}
