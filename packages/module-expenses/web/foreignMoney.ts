import {
  cardRate,
  convertMinor,
  isUsableRate,
  parseMoneyAmount,
} from "@getbroccoli/web-sdk/format";

/** The rate a card used for `foreignAmounts`, or null while an amount is missing or no amount. */
export function impliedCardRate(
  chargedText: string,
  foreignAmounts: readonly string[],
  chargedCurrency: string,
  foreignCurrency: string,
): string | null {
  const charged = positiveMinor(chargedText, chargedCurrency);
  const foreign = positiveMinors(foreignAmounts, foreignCurrency);
  if (charged === null || foreign === null) return null;
  return cardRate(charged, sum(foreign), chargedCurrency, foreignCurrency);
}

/** The company-currency minor total of `amounts` at `rate`, or null when one amount or the rate fails. */
export function companyMinor(
  amounts: readonly string[],
  sourceCurrency: string,
  targetCurrency: string,
  rate: string,
): bigint | null {
  const usable = rate.trim();
  const minors = positiveMinors(amounts, sourceCurrency);
  if (minors === null || !isUsableRate(usable)) return null;
  const converted = minors.map((minor) =>
    convertMinor(minor, usable, sourceCurrency, targetCurrency),
  );
  return converted.every((minor) => minor > 0n) ? sum(converted) : null;
}

/** `amounts` in minor units, or null while one is missing, zero or no amount. */
export function positiveMinors(amounts: readonly string[], currency: string): bigint[] | null {
  const minors = amounts.flatMap((amount) => positiveMinor(amount, currency) ?? []);
  return minors.length > 0 && minors.length === amounts.length ? minors : null;
}

export function positiveMinor(amount: string, currency: string): bigint | null {
  const parsed = parseMoneyAmount(amount.trim(), currency);
  return parsed && BigInt(parsed.minor) > 0n ? BigInt(parsed.minor) : null;
}

function sum(minors: readonly bigint[]): bigint {
  return minors.reduce((total, minor) => total + minor, 0n);
}
