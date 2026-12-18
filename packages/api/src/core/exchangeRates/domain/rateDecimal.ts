/** Ten decimal places, the scale a stored euro rate and a cross rate share. */
const UNIT = 10n ** 10n;

/** A decimal string as an integer of ten decimal places. Extra digits round half away from zero. */
export function parseRate(text: string): bigint {
  const negative = text.startsWith("-");
  const [whole = "0", fraction = ""] = (negative ? text.slice(1) : text).split(".");
  const digits = fraction.padEnd(10, "0");
  let scaled = BigInt(`${whole}${digits.slice(0, 10)}`);
  const extra = digits.slice(10);
  if (extra[0] !== undefined && extra[0] >= "5") scaled += 1n;
  return negative ? -scaled : scaled;
}

/** Ten decimal places, half away from zero already applied by the caller. */
export function formatRate(scaled: bigint): string {
  const negative = scaled < 0n;
  const absolute = negative ? -scaled : scaled;
  const fraction = (absolute % UNIT).toString().padStart(10, "0");
  return `${negative ? "-" : ""}${absolute / UNIT}.${fraction}`;
}

/** `numerator / denominator` at the numerator's scale, half away from zero. */
export function divideHalfAway(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n !== denominator < 0n;
  const absoluteNumerator = numerator < 0n ? -numerator : numerator;
  const absoluteDenominator = denominator < 0n ? -denominator : denominator;
  const quotient = absoluteNumerator / absoluteDenominator;
  const remainder = absoluteNumerator % absoluteDenominator;
  const rounded = remainder * 2n >= absoluteDenominator ? quotient + 1n : quotient;
  return negative ? -rounded : rounded;
}

export const ONE_PER_EUR = UNIT;
