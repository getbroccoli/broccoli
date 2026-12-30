import { invalidInput } from "@getbroccoli/sdk";
import { divideHalfAway, moneyAmountText, moneyText } from "@getbroccoli/sdk/money";
import type { FieldChange } from "@getbroccoli/sdk/records";

import { sum } from "./sum";

/** The UK VAT rates a line can carry; zero-rated and VAT-free both hold none but read apart in accounts. */
export const VAT_RATES = ["standard_20", "reduced_5", "zero_rated", "no_vat"] as const;

export type VatRate = (typeof VAT_RATES)[number];

const VAT_PERCENT: Record<VatRate, bigint> = {
  standard_20: 20n,
  reduced_5: 5n,
  zero_rated: 0n,
  no_vat: 0n,
};

/** What people call each rate. */
export const VAT_NAMES: Record<VatRate, string> = {
  standard_20: "20%",
  reduced_5: "5%",
  zero_rated: "0%",
  no_vat: "No VAT",
};

/** Most characters of a merchant, a place, a purpose or a description. */
export const MAX_TEXT_LENGTH = 200;

/** Most lines one expense holds; a receipt longer than this is several expenses. */
export const MAX_LINES = 50;

/** One line as a person enters it: its gross amount in the expense's currency. */
export interface LineInput {
  categoryId: string;
  description: string | null;
  amountMinor: bigint;
  vatRate: VatRate;
}

/** A line as stored: numbered from 1, with the VAT its gross amount holds. */
export interface PricedLine extends LineInput {
  position: number;
  vatMinor: bigint;
}

/** The VAT inside a gross amount, half a minor unit rounded up: £180.00 at 20% holds £30.00. */
export function vatInside(grossMinor: bigint, rate: VatRate): bigint {
  const percent = VAT_PERCENT[rate];
  return divideHalfAway(grossMinor * percent, 100n + percent);
}

/**
 * The VAT inside each line of a receipt with one rate. The running total is rounded, so the lines
 * share the receipt's rounding pennies.
 */
export function receiptVat(grossMinors: readonly bigint[], rate: VatRate): bigint[] {
  let gross = 0n;
  return grossMinors.map((minor) => {
    const before = vatInside(gross, rate);
    gross += minor;
    return vatInside(gross, rate) - before;
  });
}

/**
 * Numbers the lines and adds their VAT and totals; refuses no lines, too many, or one not above
 * zero. A company that is not VAT registered is never shown a rate, so its lines hold no VAT.
 */
export function priceLines(
  lines: readonly LineInput[],
  vatRegistered: boolean,
): {
  lines: PricedLine[];
  totalMinor: bigint;
  vatMinor: bigint;
} {
  if (lines.length === 0) throw invalidInput([{ field: "lines", code: "required" }]);
  if (lines.length > MAX_LINES) throw invalidInput([{ field: "lines", code: "too_many" }]);
  const refused = lines.flatMap(({ amountMinor }, index) =>
    amountMinor > 0n ? [] : [{ field: `lines.${index}.amount`, code: "positive" }],
  );
  if (refused.length > 0) throw invalidInput(refused);
  const priced = lines.map((line, index) => {
    const vatRate = vatRegistered ? line.vatRate : "no_vat";
    return {
      ...line,
      position: index + 1,
      vatRate,
      vatMinor: vatInside(line.amountMinor, vatRate),
    };
  });
  return {
    lines: priced,
    totalMinor: sum(priced.map(({ amountMinor }) => amountMinor)),
    vatMinor: sum(priced.map(({ vatMinor }) => vatMinor)),
  };
}

/** One line as history shows it. A mileage line has no category, so it reads as Mileage. */
type HistoryLine = { categoryId: string | null; amountMinor: bigint };

const KIND_NAMES = { receipt: "Expense", mileage: "Mileage", per_diem: "Per diem" } as const;

/** What a line without a category is called: "Mileage" or "Per diem". */
export function kindName(kind: keyof typeof KIND_NAMES): string {
  return KIND_NAMES[kind];
}

/**
 * An expense in text, as the screens name it: its merchant, "Mileage · 38 miles to York and back"
 * or "Per diem · Client visit".
 */
export function expenseName(
  expense: {
    kind: keyof typeof KIND_NAMES;
    merchant: string | null;
    description: string | null;
  },
  journey: { miles: string; destination: string; returnJourney: boolean } | undefined,
): string {
  const { kind, merchant, description } = expense;
  if (kind === "per_diem" && description) return `${KIND_NAMES.per_diem} · ${description}`;
  if (kind !== "mileage" || !journey) return merchant ?? KIND_NAMES[kind];
  const miles = Number(journey.miles).toLocaleString("en-GB");
  const back = journey.returnJourney ? " and back" : "";
  return `${KIND_NAMES.mileage} · ${miles} miles to ${journey.destination}${back}`;
}

/**
 * The expense's lines before and after as one history change, each line as its category and
 * amount ("Meals £30.00"); null when they read the same.
 */

export function expenseLinesChange(
  before: readonly HistoryLine[],
  after: readonly HistoryLine[],
  currency: string,
  categoryNames: ReadonlyMap<string, string>,
  kind: keyof typeof KIND_NAMES,
): FieldChange | null {
  const text = (lines: readonly HistoryLine[]) =>
    lines
      .map(({ categoryId, amountMinor }) => {
        const name = categoryId === null ? kindName(kind) : (categoryNames.get(categoryId) ?? "");
        return `${name} ${moneyText({ minor: amountMinor, currency })}`;
      })
      .join(", ");
  const oldValue = text(before);
  const newValue = text(after);
  return oldValue === newValue ? null : { field: "lines", oldValue, newValue };
}

const VAT_RATE_CELL: Record<VatRate, string> = {
  standard_20: "20",
  reduced_5: "5",
  zero_rated: "0",
  no_vat: "",
};

/** One accounts row: category, net, VAT, gross, VAT rate, original currency and amount, rate, source, miles, rate pence, taxable excess. */
export function accountsLineCells(line: {
  categoryName: string | null;
  amountMinor: bigint;
  vatMinor: bigint;
  vatRate: VatRate;
  currency: string;
  miles: string | null;
  ratePence: number | null;
  taxableMinor: bigint;
  originalCurrency: string | null;
  originalMinor: bigint | null;
  rate: string | null;
  source: string | null;
}): string[] {
  const money = (minor: bigint) => moneyAmountText({ minor, currency: line.currency });
  const original =
    line.originalMinor === null || line.originalCurrency === null
      ? ""
      : moneyAmountText({ minor: line.originalMinor, currency: line.originalCurrency });
  return [
    line.categoryName ?? "",
    money(line.amountMinor - line.vatMinor),
    money(line.vatMinor),
    money(line.amountMinor),
    VAT_RATE_CELL[line.vatRate],
    line.originalCurrency ?? "",
    original,
    line.rate ?? "",
    line.source ?? "",
    line.miles ?? "",
    line.ratePence === null ? "" : String(line.ratePence),
    money(line.taxableMinor),
  ];
}
