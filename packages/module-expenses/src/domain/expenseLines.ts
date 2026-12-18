import { invalidInput } from "@getbroccoli/sdk";
import { moneyText } from "@getbroccoli/sdk/money";
import type { FieldChange } from "@getbroccoli/sdk/records";

/** The UK VAT rates a line can carry; zero-rated and VAT-free both hold none but read apart in accounts. */
export const VAT_RATES = ["standard_20", "reduced_5", "zero_rated", "no_vat"] as const;

export type VatRate = (typeof VAT_RATES)[number];

const VAT_PERCENT: Record<VatRate, bigint> = {
  standard_20: 20n,
  reduced_5: 5n,
  zero_rated: 0n,
  no_vat: 0n,
};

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
  const divisor = 100n + percent;
  return (grossMinor * percent * 2n + divisor) / (2n * divisor);
}

/** Numbers the lines and adds their VAT and totals; refuses no lines, too many, or one not above zero. */
export function priceLines(lines: readonly LineInput[]): {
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
  const priced = lines.map((line, index) => ({
    ...line,
    position: index + 1,
    vatMinor: vatInside(line.amountMinor, line.vatRate),
  }));
  return {
    lines: priced,
    totalMinor: priced.reduce((sum, { amountMinor }) => sum + amountMinor, 0n),
    vatMinor: priced.reduce((sum, { vatMinor }) => sum + vatMinor, 0n),
  };
}

/**
 * The expense's lines before and after as one history change, each line as its category and
 * amount ("Meals £30.00"); null when they read the same.
 */
export function expenseLinesChange(
  before: readonly Pick<LineInput, "categoryId" | "amountMinor">[],
  after: readonly Pick<LineInput, "categoryId" | "amountMinor">[],
  currency: string,
  categoryNames: ReadonlyMap<string, string>,
): FieldChange | null {
  const text = (lines: typeof before) =>
    lines
      .map(
        ({ categoryId, amountMinor }) =>
          `${categoryNames.get(categoryId) ?? ""} ${moneyText({ minor: amountMinor, currency })}`,
      )
      .join(", ");
  const oldValue = text(before);
  const newValue = text(after);
  return oldValue === newValue ? null : { field: "lines", oldValue, newValue };
}
