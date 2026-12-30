import { invalidInput, parseUuid } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import {
  cardRate,
  convertMinor,
  differsFromReference,
  isUsableRate,
  type ExchangeRates,
} from "@getbroccoli/sdk/exchangeRates";
import { parseCurrencyCode, parseMoneyAmount } from "@getbroccoli/sdk/money";

import {
  type ExpenseFields,
  type ExpenseLineWrite,
  expenseSettingsRepository,
  settingsRepository,
} from "../db";
import { priceLines, shareCharged, sum, tenPlaces, type VatRate } from "../domain";

import type { ExpenseInput } from "./expenseInput";

type ReceiptMoney = Pick<
  ExpenseFields,
  | "totalMinor"
  | "totalCurrency"
  | "lines"
  | "foreignCurrency"
  | "foreignTotalMinor"
  | "foreignRate"
  | "foreignSource"
  | "foreignRateDate"
  | "foreignFlag"
>;

const NO_FOREIGN = {
  foreignCurrency: null,
  foreignTotalMinor: null,
  foreignRate: null,
  foreignSource: null,
  foreignRateDate: null,
  foreignFlag: null,
} as const;

/**
 * Prices a receipt in the company currency, converting a foreign one line by line. With `mayWait`,
 * a foreign one without an ECB rate keeps its original amounts only.
 */
export async function pricedReceipt(
  tx: Tx,
  input: ExpenseInput,
  currency: string,
  exchangeRates: ExchangeRates,
  mayWait: boolean,
): Promise<ReceiptMoney> {
  const { vatRegistered } = await settingsRepository(tx).read();
  if (!input.foreign) return domesticReceipt(input, currency, vatRegistered);
  return foreignReceipt(tx, input, currency, exchangeRates, vatRegistered, mayWait);
}

function domesticReceipt(
  input: ExpenseInput,
  currency: string,
  vatRegistered: boolean,
): ReceiptMoney {
  const priced = priceLines(domesticLines(input, currency), vatRegistered);
  return {
    totalMinor: priced.totalMinor,
    totalCurrency: currency,
    lines: priced.lines.map((line) => receiptLine(line, null)),
    ...NO_FOREIGN,
  };
}

async function foreignReceipt(
  tx: Tx,
  input: ExpenseInput,
  currency: string,
  exchangeRates: ExchangeRates,
  vatRegistered: boolean,
  mayWait: boolean,
): Promise<ReceiptMoney> {
  const foreign = input.foreign!;
  const code = parseCurrencyCode(foreign.currency);
  if (!code || code === currency) throw invalidInput([{ field: "currency", code: "invalid" }]);
  const originals = originalLines(input, code);
  const foreignTotal = sum(originals.map((line) => line.originalMinor));
  const reference = await exchangeRates.rateFor(tx, {
    from: code,
    to: currency,
    on: input.spendDate,
  });
  if (mayWait && !reference && foreign.source === "ecb_daily")
    return waitingReceipt(originals, code, currency, vatRegistered);
  const settled = settle(foreign, foreignTotal, currency, code, input.spendDate, reference);
  const originalMinors = originals.map((line) => line.originalMinor);
  const amounts =
    settled.chargedMinor === null
      ? originalMinors.map((minor) => convertMinor(minor, settled.rate, code, currency))
      : shareCharged(settled.chargedMinor, originalMinors);
  const priced = priceLines(
    originals.map((line, index) => ({ ...line, amountMinor: amounts[index]! })),
    vatRegistered,
  );
  const { foreignRateTolerancePercent } = await expenseSettingsRepository(tx).read();
  return {
    totalMinor: priced.totalMinor,
    totalCurrency: currency,
    lines: priced.lines.map((line, index) =>
      receiptLine(line, { minor: originals[index]!.originalMinor, currency: code }),
    ),
    foreignCurrency: code,
    foreignTotalMinor: foreignTotal,
    foreignRate: settled.rate,
    foreignSource: foreign.source,
    foreignRateDate: settled.rateDate,
    foreignFlag: flagFor(foreign.source, settled.rate, reference, foreignRateTolerancePercent),
  };
}

/** The receipt's own amounts, under the same line rules, with no company amount until a rate comes. */
function waitingReceipt(
  originals: ReturnType<typeof originalLines>,
  code: string,
  currency: string,
  vatRegistered: boolean,
): ReceiptMoney {
  const { lines } = priceLines(originals, vatRegistered);
  return {
    totalMinor: null,
    totalCurrency: currency,
    lines: lines.map((line) => ({
      ...receiptLine(line, { minor: line.amountMinor, currency: code }),
      amountMinor: null,
      vatMinor: 0n,
    })),
    ...NO_FOREIGN,
  };
}

function settle(
  foreign: NonNullable<ExpenseInput["foreign"]>,
  foreignTotal: bigint,
  currency: string,
  code: string,
  spendDate: string,
  reference: { rate: string; rateDate: string } | null,
): { rate: string; rateDate: string; chargedMinor: bigint | null } {
  if (foreign.source === "ecb_daily") {
    if (!reference) throw invalidInput([{ field: "rate", code: "unavailable" }]);
    return { ...reference, chargedMinor: null };
  }
  if (foreign.source === "entered_rate")
    return { rate: enteredRate(foreign.rate), rateDate: spendDate, chargedMinor: null };
  const charged = foreign.chargedTotal ? parseMoneyAmount(foreign.chargedTotal, currency) : null;
  if (!charged || charged.minor <= 0n || foreignTotal <= 0n) {
    throw invalidInput([{ field: "chargedTotal", code: "invalid" }]);
  }
  const rate = cardRate(charged.minor, foreignTotal, currency, code);
  if (!isUsableRate(rate)) throw invalidInput([{ field: "chargedTotal", code: "invalid" }]);
  return {
    rate,
    rateDate: spendDate,
    chargedMinor: charged.minor,
  };
}

function flagFor(
  source: NonNullable<ExpenseInput["foreign"]>["source"],
  rate: string,
  reference: { rate: string } | null,
  tolerancePercent: number,
): "differs_from_reference" | null {
  if (source !== "card_statement" || !reference) return null;
  return differsFromReference(rate, reference.rate, tolerancePercent)
    ? "differs_from_reference"
    : null;
}

function enteredRate(text: string | undefined): string {
  if (!text || !isUsableRate(text)) throw invalidInput([{ field: "rate", code: "invalid" }]);
  return tenPlaces(text);
}

function domesticLines(input: ExpenseInput, currency: string) {
  return mappedLines(input, (line, index) => {
    if (line.amount === undefined || line.original !== undefined) {
      return { refusal: { field: `lines.${index}.amount`, code: "invalid" }, amountMinor: 0n };
    }
    const amount = parseMoneyAmount(line.amount, currency);
    return amount
      ? { refusal: null, amountMinor: amount.minor }
      : { refusal: { field: `lines.${index}.amount`, code: "invalid" }, amountMinor: 0n };
  });
}

function originalLines(input: ExpenseInput, currency: string) {
  return mappedLines(input, (line, index) => {
    if (line.amount !== undefined || line.original === undefined) {
      return { refusal: { field: `lines.${index}.amount`, code: "invalid" }, amountMinor: 0n };
    }
    const amount = parseMoneyAmount(line.original, currency);
    return amount
      ? { refusal: null, amountMinor: amount.minor }
      : { refusal: { field: `lines.${index}.original`, code: "invalid" }, amountMinor: 0n };
  }).map((line) => ({ ...line, originalMinor: line.amountMinor }));
}

function mappedLines(
  input: ExpenseInput,
  amountOf: (
    line: ExpenseInput["lines"][number],
    index: number,
  ) => { refusal: { field: string; code: string } | null; amountMinor: bigint },
) {
  const refused: { field: string; code: string }[] = [];
  const lines = input.lines.map((line, index) => {
    const { refusal, amountMinor } = amountOf(line, index);
    if (refusal) refused.push(refusal);
    return {
      categoryId: parseUuid(line.categoryId) ?? "",
      description: shortText(line.description, `lines.${index}.description`),
      amountMinor,
      vatRate: line.vatRate,
    };
  });
  if (refused.length > 0) throw invalidInput(refused);
  return lines;
}

function receiptLine(
  line: {
    position: number;
    categoryId: string;
    description: string | null;
    amountMinor: bigint;
    vatRate: VatRate;
    vatMinor: bigint;
  },
  original: { minor: bigint; currency: string } | null,
): ExpenseLineWrite {
  return {
    ...line,
    miles: null,
    ratePence: null,
    taxableMinor: 0n,
    originalMinor: original?.minor ?? null,
    originalCurrency: original?.currency ?? null,
  };
}

function shortText(text: string | null, field: string): string | null {
  const trimmed = text?.trim() || null;
  if ((trimmed?.length ?? 0) > 200) throw invalidInput([{ field, code: "too_long" }]);
  return trimmed;
}
