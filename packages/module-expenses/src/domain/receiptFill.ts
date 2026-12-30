import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import { convertMinor } from "@getbroccoli/sdk/exchangeRates";
import type { ReceiptField, ReceiptReadResult, ReceiptReading } from "@getbroccoli/sdk/files";
import { parseCurrencyCode, parseMoneyAmount } from "@getbroccoli/sdk/money";

import { MAX_LINES, MAX_TEXT_LENGTH, type VatRate, vatInside } from "./expenseLines";
import { sum } from "./sum";

/** A field a receipt reading may write. The client never sends these. */
export const RECEIPT_MARKS = [
  "merchant",
  "spend_date",
  "total",
  "vat",
  "category",
  "currency",
  "description",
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
  description: string | null;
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
  vatRegistered: boolean;
  categories: readonly ReceiptCategory[];
  stored: StoredReceipt;
  rate: ReceiptRate | null;
}

/** One receipt line a reading would store. */
export interface ReceiptFillLine {
  categoryId: string | null;
  description: string | null;
  amountMinor: bigint;
  vatRate: VatRate;
  vatMinor: bigint;
  originalMinor: bigint | null;
  originalCurrency: string | null;
  /** The receipt's item the line came from, as its index in the reading. Left out for the whole total. */
  item?: number;
}

/** The fields a reading writes. Null means leave the stored value alone. */
export interface ReceiptFill {
  outcome: "failed" | "ignored" | "filled";
  fieldCount: number;
  merchant: string | null;
  description: string | null;
  spendDate: string | null;
  lines: ReceiptFillLine[];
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
const VAT_BY_TEXT = new Map<string, VatRate>([
  ["20", "standard_20"],
  ["20.00", "standard_20"],
  ["5", "reduced_5"],
  ["5.00", "reduced_5"],
  ["0", "zero_rated"],
  ["0.00", "zero_rated"],
]);

/** Turns a receipt reading into the empty fields it may fill. Failed readings fill nothing. */
export function fillFromReceipt(input: ReceiptFillInput): ReceiptFill {
  if (input.result.status === "failed") return blank("failed");
  const { reading } = input.result;
  const { stored } = input;
  const merchant = stored.merchant === null ? shortText(confident(reading.merchant)) : null;
  const description =
    stored.description === null ? shortText(confident(reading.receiptNumber)) : null;
  const spendDate = stored.spendDate === null ? receiptDate(reading.date, input.today) : null;
  const money = moneyOf(input, reading);
  const marks: ReceiptMark[] = [];
  if (merchant !== null) marks.push("merchant");
  if (spendDate !== null) marks.push("spend_date");
  if (money.totalMinor !== null) marks.push("total");
  if (money.lines.some((line) => line.vatRate !== "no_vat")) marks.push("vat");
  if (money.lines.some((line) => line.categoryId !== null)) marks.push("category");
  if (money.receiptTotal && money.receiptTotal.currency !== input.companyCurrency)
    marks.push("currency");
  if (description !== null) marks.push("description");
  return {
    outcome: marks.length === 0 ? "ignored" : "filled",
    fieldCount: marks.length,
    merchant,
    description,
    spendDate,
    ...money,
    marks,
  };
}

type ReceiptMoney = Pick<ReceiptFill, "lines" | "totalMinor" | "receiptTotal" | "foreign">;

function moneyOf(input: ReceiptFillInput, reading: ReceiptReading): ReceiptMoney {
  if (input.stored.totalMinor !== null || input.stored.lineCount > 0) return noMoney();
  const code = currencyOf(reading.currency);
  const text = confident(reading.total)?.trim() ?? "";
  const amount = code ? parseMoneyAmount(text, code) : null;
  if (!code || !amount || amount.minor <= 0n) return noMoney();
  const receiptTotal = { minor: amount.minor, currency: code };
  const foreign = code !== input.companyCurrency;
  if (foreign && !input.rate) return { ...noMoney(), receiptTotal };

  const items = itemsOf(reading.items, receiptTotal);
  const totalLine = [{ description: null, minor: amount.minor }];
  let lines = priceItems(input, reading, items ?? totalLine, receiptTotal);
  if (items && lines.length === 0) lines = priceItems(input, reading, totalLine, receiptTotal);
  if (lines.length === 0) return { ...noMoney(), receiptTotal };
  return {
    lines,
    totalMinor: sum(lines.map((line) => line.amountMinor)),
    receiptTotal,
    foreign:
      foreign && input.rate
        ? {
            currency: code,
            totalMinor: amount.minor,
            ...input.rate,
            source: "ecb_daily",
          }
        : null,
  };
}

type Item = { description: string | null; minor: bigint; item?: number };
type Total = { currency: string; minor: bigint };

/** The reader tolerates small discrepancies. A draft must account for every penny. */
function itemsOf(items: ReceiptReading["items"], total: Total): Item[] | null {
  if (
    "unread" in items ||
    items.confidence < CONFIDENCE ||
    items.value.length < 2 ||
    items.value.length > MAX_LINES
  )
    return null;
  const lines: Item[] = [];
  for (const [index, item] of items.value.entries()) {
    const description = shortText(item.description);
    const amount = parseMoneyAmount(item.amount.trim(), total.currency);
    if (!description || !amount || amount.minor < 0n) return null;
    if (amount.minor === 0n) continue;
    lines.push({ description, minor: amount.minor, item: index });
  }
  return lines.length >= 2 && sum(lines.map((line) => line.minor)) === total.minor ? lines : null;
}

function priceItems(
  input: ReceiptFillInput,
  reading: ReceiptReading,
  items: Item[],
  total: Total,
): ReceiptFillLine[] {
  const { categories, companyCurrency } = input;
  const rate = total.currency === companyCurrency ? null : input.rate;
  const vatRate = vatOf(reading, total, input.vatRegistered);
  const categoryIds = new Map(categories.map(({ name, id }) => [name.toLowerCase(), id]));
  const category = confident(reading.categoryName)?.trim().toLowerCase();
  const defaultId =
    categoryIds.get(category ?? "") ?? (items.length > 1 ? categoryIds.get("other") : null);
  const lines: ReceiptFillLine[] = [];
  let gross = 0n;
  for (const { description, minor, item } of items) {
    const amountMinor = rate
      ? convertMinor(minor, rate.rate, total.currency, companyCurrency)
      : minor;
    if (amountMinor <= 0n) return [];
    // Round the running VAT once so the lines share the receipt's rounding pennies.
    const vatMinor = vatInside(gross + amountMinor, vatRate) - vatInside(gross, vatRate);
    gross += amountMinor;
    lines.push({
      categoryId: categoryIds.get(description?.toLowerCase() ?? "") ?? defaultId ?? null,
      description,
      amountMinor,
      vatRate,
      vatMinor,
      originalMinor: rate ? minor : null,
      originalCurrency: rate ? total.currency : null,
      item,
    });
  }
  return lines;
}

function shortText(value: string | null): string | null {
  const text = value?.trim();
  return text && text.length <= MAX_TEXT_LENGTH && !text.includes("\0") ? text : null;
}

/** A confident real calendar day on or before `today`. An impossible day such as 31 February is refused. */
export function receiptDate(field: ReceiptField, today: string): string | null {
  if ("unread" in field || field.confidence < CONFIDENCE) return null;
  if (!parseCalendarDate(field.value) || field.value > today) return null;
  return field.value;
}

function vatOf(reading: ReceiptReading, total: Total, registered: boolean): VatRate {
  const rate = VAT_BY_TEXT.get(confident(reading.vatRate)?.trim() ?? "");
  if (!rate || !registered) return "no_vat";
  const printed = confident(reading.vatAmount);
  if (
    printed !== null &&
    parseMoneyAmount(printed.trim(), total.currency)?.minor !== vatInside(total.minor, rate)
  )
    return "no_vat";
  return rate;
}

function currencyOf(field: ReceiptField): string | null {
  const text = confident(field)?.trim();
  return text ? parseCurrencyCode(text) : null;
}

function confident(field: ReceiptField): string | null {
  if ("unread" in field || field.confidence < CONFIDENCE) return null;
  return field.value;
}

function noMoney(): ReceiptMoney {
  return { lines: [], totalMinor: null, receiptTotal: null, foreign: null };
}

function blank(outcome: ReceiptFill["outcome"]): ReceiptFill {
  return {
    outcome,
    fieldCount: 0,
    merchant: null,
    description: null,
    spendDate: null,
    ...noMoney(),
    marks: [],
  };
}
