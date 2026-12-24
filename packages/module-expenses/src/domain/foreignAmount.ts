import { CURRENCY_MINOR_UNITS } from "@getbroccoli/sdk/money";

import { sum } from "./sum";

const UNIT = 10n ** 10n;

/** Minor units of `target` for an amount in `source` at `rate`, half up. */
export function convertMinor(
  sourceMinor: bigint,
  rate: string,
  source: string,
  target: string,
): bigint {
  const scaleDelta = scaleOf(target) - scaleOf(source);
  const numerator = sourceMinor * parseRate(rate) * ten(scaleDelta);
  const denominator = UNIT * ten(-scaleDelta);
  return divideHalfUp(numerator, denominator);
}

/**
 * What a card charged, shared over a receipt's lines by their foreign amounts. Each line rounds
 * alone and gets at least a penny; pennies left over go to or come from the largest line, so the
 * lines add up to the charge. A charge below a penny a line leaves one at zero, which is refused.
 */
export function shareCharged(chargedMinor: bigint, foreignMinors: readonly bigint[]): bigint[] {
  const foreignTotal = sum(foreignMinors);
  const shares = foreignMinors.map((minor) => {
    const share = divideHalfUp(chargedMinor * minor, foreignTotal);
    return minor > 0n && share === 0n ? 1n : share;
  });
  let left = chargedMinor - sum(shares);
  while (left !== 0n) {
    const penny = left > 0n ? 1n : -1n;
    const largest = shares.reduce((at, share, index) => (share > shares[at]! ? index : at), 0);
    shares[largest]! += penny;
    left -= penny;
  }
  return shares;
}

/** `charged / foreign`, adjusted for scale, as ten decimal places. */
export function cardRate(
  chargedMinor: bigint,
  foreignMinor: bigint,
  charged: string,
  foreign: string,
): string {
  const scaleDelta = scaleOf(foreign) - scaleOf(charged);
  const numerator = chargedMinor * ten(scaleDelta) * UNIT;
  const denominator = foreignMinor * ten(-scaleDelta);
  return formatRate(divideHalfUp(numerator, denominator));
}

/** Whether a rate is above zero and small enough to store: ten digits before the point. */
export function isUsableRate(rate: string): boolean {
  return /[1-9]/.test(rate) && /^\d{1,10}(\.\d{1,10})?$/.test(rate);
}

/** A usable rate as stored and shown: ten decimal places. */
export function tenPlaces(rate: string): string {
  return formatRate(parseRate(rate));
}

/** Whether `|derived − reference| / reference` is above `tolerancePercent`. */
export function differsFromReference(
  derived: string,
  reference: string,
  tolerancePercent: number,
): boolean {
  const derivedRate = parseRate(derived);
  const referenceRate = parseRate(reference);
  const difference =
    derivedRate > referenceRate ? derivedRate - referenceRate : referenceRate - derivedRate;
  return difference * 100n > referenceRate * BigInt(tolerancePercent);
}

function scaleOf(currency: string): number {
  return CURRENCY_MINOR_UNITS[currency] ?? 2;
}

function ten(exponent: number): bigint {
  return exponent > 0 ? 10n ** BigInt(exponent) : 1n;
}

function divideHalfUp(numerator: bigint, denominator: bigint): bigint {
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  return remainder * 2n >= denominator ? quotient + 1n : quotient;
}

function parseRate(text: string): bigint {
  const [whole = "0", fraction = ""] = text.split(".");
  return BigInt(`${whole}${fraction.padEnd(10, "0").slice(0, 10)}`);
}

function formatRate(scaled: bigint): string {
  const fraction = (scaled % UNIT).toString().padStart(10, "0");
  return `${scaled / UNIT}.${fraction}`;
}
