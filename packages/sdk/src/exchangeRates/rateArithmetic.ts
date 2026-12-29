import { CURRENCY_MINOR_UNITS, divideHalfAway, parseCurrencyCode } from "../money";

/** A rate of one, as `parseRate` returns it: ten decimal places, the scale a stored rate has. */
const ONE = 10n ** 10n;

/** Whether a rate is above zero and small enough to store: ten digits either side of the point. */
export function isUsableRate(rate: string): boolean {
  return /[1-9]/.test(rate) && /^\d{1,10}(\.\d{1,10})?$/.test(rate);
}

/** A decimal string as an integer of ten decimal places. Extra digits round half away from zero. */
export function parseRate(text: string): bigint {
  const negative = text.startsWith("-");
  const [whole = "0", fraction = ""] = (negative ? text.slice(1) : text).split(".");
  const digits = fraction.padEnd(10, "0");
  const roundsUp = (digits[10] ?? "0") >= "5";
  const scaled = BigInt(`${whole}${digits.slice(0, 10)}`) + (roundsUp ? 1n : 0n);
  return negative ? -scaled : scaled;
}

/** What `parseRate` returned, as text with all ten decimal places. */
export function formatRate(scaled: bigint): string {
  const negative = scaled < 0n;
  const absolute = negative ? -scaled : scaled;
  const fraction = (absolute % ONE).toString().padStart(10, "0");
  return `${negative ? "-" : ""}${absolute / ONE}.${fraction}`;
}

/** Minor units of `target` for an amount in `source` at `rate`, half away from zero. */
export function convertMinor(
  sourceMinor: bigint,
  rate: string,
  source: string,
  target: string,
): bigint {
  const scaleDelta = scaleOf(target) - scaleOf(source);
  return divideHalfAway(sourceMinor * parseRate(rate) * ten(scaleDelta), ONE * ten(-scaleDelta));
}

/** The rate a card used, `charged / foreign` adjusted for scale, as text of ten decimal places. */
export function cardRate(
  chargedMinor: bigint,
  foreignMinor: bigint,
  charged: string,
  foreign: string,
): string {
  const scaleDelta = scaleOf(foreign) - scaleOf(charged);
  return formatRate(
    divideHalfAway(chargedMinor * ten(scaleDelta) * ONE, foreignMinor * ten(-scaleDelta)),
  );
}

/** Whether `|derived − reference| / reference` is above `tolerancePercent`. */
export function differsFromReference(
  derived: string,
  reference: string,
  tolerancePercent: number,
): boolean {
  const referenceRate = parseRate(reference);
  const difference = parseRate(derived) - referenceRate;
  const distance = difference < 0n ? -difference : difference;
  return distance * 100n > referenceRate * BigInt(tolerancePercent);
}

function scaleOf(currency: string): number {
  if (!parseCurrencyCode(currency)) throw new Error("A rate needs a supported currency");
  return CURRENCY_MINOR_UNITS[currency]!;
}

/** 10^exponent for a positive exponent, otherwise 1. */
function ten(exponent: number): bigint {
  return exponent > 0 ? 10n ** BigInt(exponent) : 1n;
}
