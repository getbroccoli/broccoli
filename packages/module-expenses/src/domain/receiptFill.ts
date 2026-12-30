import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import { convertMinor } from "@getbroccoli/sdk/exchangeRates";
import type { ReceiptField, ReceiptReadResult, ReceiptReading } from "@getbroccoli/sdk/files";
import { parseCurrencyCode, parseMoneyAmount } from "@getbroccoli/sdk/money";

import { MAX_LINES, MAX_TEXT_LENGTH, receiptVat, type VatRate, vatInside } from "./expenseLines";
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
  companyCurrency: string;
  vatRegistered: boolean;
  categories: readonly ReceiptCategory[];
  stored: StoredReceipt;
  rate: ReceiptRate | null;
  /** Whether foreign lines may be kept without a rate. If not, only the receipt's total is. */
  mayWait: boolean;
}

/** One receipt line a reading would store. */
export interface ReceiptFillLine {
  categoryId: string | null;
  description: string | null;
  /** Null on a foreign line while no exchange rate is stored for it. */
  amountMinor: bigint | null;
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
  const spendDate = stored.spendDate === null ? receiptDate(reading.date) : null;
  const money = moneyOf(input, reading);
  const marks: ReceiptMark[] = [];
  if (merchant !== null) marks.push("merchant");
  if (spendDate !== null) marks.push("spend_date");
  if (money.lines.length > 0) marks.push("total");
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
  if (foreign && !input.rate && !input.mayWait) return { ...noMoney(), receiptTotal };

  const items = itemsOf(reading.items, receiptTotal);
  const totalLine = [{ description: null, minor: amount.minor }];
  let lines = priceItems(input, reading, items ?? totalLine, receiptTotal);
  if (items && lines.length === 0) lines = priceItems(input, reading, totalLine, receiptTotal);
  if (lines.length === 0) return { ...noMoney(), receiptTotal };
  return {
    lines,
    totalMinor:
      foreign && !input.rate ? null : sum(lines.flatMap(({ amountMinor }) => amountMinor ?? [])),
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

type Item = { description: string | null; minor: bigint };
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
  for (const item of items.value) {
    const description = shortText(item.description);
    const amount = parseMoneyAmount(item.amount.trim(), total.currency);
    if (!description || !amount || amount.minor < 0n) return null;
    if (amount.minor === 0n) continue;
    lines.push({ description, minor: amount.minor });
  }
  return lines.length >= 2 && sum(lines.map((line) => line.minor)) === total.minor ? lines : null;
}

function priceItems(
  input: ReceiptFillInput,
  reading: ReceiptReading,
  items: Item[],
  total: Total,
): ReceiptFillLine[] {
  const { categories, companyCurrency, rate } = input;
  const foreign = total.currency !== companyCurrency;
  const vatRate = vatOf(reading, total, input.vatRegistered);
  const categoryIds = new Map(categories.map(({ name, id }) => [name.toLowerCase(), id]));
  const category = confident(reading.categoryName)?.trim().toLowerCase();
  const defaultId =
    categoryIds.get(category ?? "") ?? (items.length > 1 ? categoryIds.get("other") : null);
  // Without a rate a foreign line waits with its original amount only.
  const amounts = items.map(({ minor }) =>
    foreign ? rate && convertMinor(minor, rate.rate, total.currency, companyCurrency) : minor,
  );
  if (amounts.some((amount) => amount !== null && amount <= 0n)) return [];
  const vat = receiptVat(
    amounts.map((amount) => amount ?? 0n),
    vatRate,
  );
  return items.map(({ description, minor }, index) => ({
    categoryId: categoryIds.get(description?.toLowerCase() ?? "") ?? defaultId ?? null,
    description,
    amountMinor: amounts[index]!,
    vatRate,
    vatMinor: vat[index]!,
    originalMinor: foreign ? minor : null,
    originalCurrency: foreign ? total.currency : null,
  }));
}

function shortText(value: string | null): string | null {
  const text = value?.trim();
  return text && text.length <= MAX_TEXT_LENGTH && !text.includes("\0") ? text : null;
}

/** A confident real calendar day, even a future one, for the person to check. Refuses 31 February. */
export function receiptDate(field: ReceiptField): string | null {
  if ("unread" in field || field.confidence < CONFIDENCE) return null;
  return parseCalendarDate(field.value) ?? null;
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
