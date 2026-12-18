const UNIT = 10n ** 10n;

/** Company-currency minor units for a foreign amount at `rate`, half up. */
export function convertMinor(
  sourceMinor: bigint,
  rate: string,
  sourceScale: number,
  targetScale: number,
): bigint {
  const scaleDelta = targetScale - sourceScale;
  const numerator = sourceMinor * parseRate(rate) * ten(scaleDelta);
  const denominator = UNIT * ten(-scaleDelta);
  return divideHalfUp(numerator, denominator);
}

/** `charged / foreign`, adjusted for scale, as ten decimal places. */
export function cardRate(
  chargedMinor: bigint,
  foreignMinor: bigint,
  chargedScale: number,
  foreignScale: number,
): string {
  const scaleDelta = foreignScale - chargedScale;
  const numerator = chargedMinor * ten(scaleDelta) * UNIT;
  const denominator = foreignMinor * ten(-scaleDelta);
  return formatRate(divideHalfUp(numerator, denominator));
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
