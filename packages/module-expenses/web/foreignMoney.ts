import { CURRENCY_MINOR_UNITS, parseMoneyAmount } from "@getbroccoli/web-sdk/format";

// The browser cannot import the module's domain, so this repeats src/domain/foreignAmount.ts for an
// answer while typing. Both sides' tests run the same cases.

const UNIT = 10n ** 10n;

/** Company-currency minor units for one foreign amount at `rate`, or null when `rate` is not a rate. */
function convertedMinor(
  sourceMinor: bigint,
  rate: string,
  sourceScale: number,
  targetScale: number,
): bigint | null {
  const parsed = parseRate(rate);
  if (parsed === null) return null;
  const scaleDelta = targetScale - sourceScale;
  const numerator = sourceMinor * parsed * scaleOf(scaleDelta);
  const denominator = UNIT * scaleOf(-scaleDelta);
  return halfUp(numerator, denominator);
}

/** `charged / foreign` at ten decimal places, or null when either amount is missing. */
export function impliedCardRate(
  chargedText: string,
  foreignAmounts: readonly string[],
  chargedCurrency: string,
  foreignCurrency: string,
): string | null {
  const chargedScale = CURRENCY_MINOR_UNITS[chargedCurrency];
  const foreignScale = CURRENCY_MINOR_UNITS[foreignCurrency];
  const charged = parseMoneyAmount(chargedText.trim(), chargedCurrency);
  if (chargedScale === undefined || foreignScale === undefined || !charged) return null;
  const chargedMinor = BigInt(charged.minor);
  const foreignMinor = sumMinor(foreignAmounts, foreignCurrency);
  if (chargedMinor <= 0n || foreignMinor === null) return null;
  const scaled = halfUp(
    chargedMinor * scaleOf(foreignScale - chargedScale) * UNIT,
    foreignMinor * scaleOf(chargedScale - foreignScale),
  );
  const fraction = (scaled % UNIT).toString().padStart(10, "0");
  return `${(scaled / UNIT).toString()}.${fraction}`;
}

/** The company-currency minor total of `amounts` at `rate`, or null when one amount or the rate fails. */
export function companyMinor(
  amounts: readonly string[],
  sourceCurrency: string,
  targetCurrency: string,
  rate: string,
): bigint | null {
  const sourceScale = CURRENCY_MINOR_UNITS[sourceCurrency];
  const targetScale = CURRENCY_MINOR_UNITS[targetCurrency];
  if (sourceScale === undefined || targetScale === undefined || amounts.length === 0) return null;
  let total = 0n;
  for (const amount of amounts) {
    const parsed = parseMoneyAmount(amount.trim(), sourceCurrency);
    if (!parsed || BigInt(parsed.minor) <= 0n) return null;
    const converted = convertedMinor(BigInt(parsed.minor), rate, sourceScale, targetScale);
    if (converted === null || converted <= 0n) return null;
    total += converted;
  }
  return total;
}

/** Whether `|derived − reference| / reference` is above `tolerancePercent`. */
export function rateDiffers(derived: string, reference: string, tolerancePercent: number): boolean {
  const derivedRate = parseRate(derived);
  const referenceRate = parseRate(reference);
  if (derivedRate === null || referenceRate === null || referenceRate === 0n) return false;
  const difference =
    derivedRate > referenceRate ? derivedRate - referenceRate : referenceRate - derivedRate;
  return difference * 100n > referenceRate * BigInt(tolerancePercent);
}

function sumMinor(amounts: readonly string[], currency: string): bigint | null {
  if (amounts.length === 0) return null;
  let total = 0n;
  for (const amount of amounts) {
    const parsed = parseMoneyAmount(amount.trim(), currency);
    if (!parsed || BigInt(parsed.minor) <= 0n) return null;
    total += BigInt(parsed.minor);
  }
  return total > 0n ? total : null;
}

function parseRate(text: string): bigint | null {
  const trimmed = text.trim();
  if (!/^\d+(\.\d{1,10})?$/.test(trimmed)) return null;
  const dot = trimmed.indexOf(".");
  const whole = dot === -1 ? trimmed : trimmed.slice(0, dot);
  const fraction = dot === -1 ? "" : trimmed.slice(dot + 1);
  return BigInt(whole + fraction.padEnd(10, "0").slice(0, 10));
}

/** 10^exponent for a positive exponent, otherwise 1. */
function scaleOf(exponent: number): bigint {
  return exponent > 0 ? 10n ** BigInt(exponent) : 1n;
}

/** Half up, for a positive numerator and denominator. */
function halfUp(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator / 2n) / denominator;
}
