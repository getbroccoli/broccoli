const currencyNames = new Intl.DisplayNames("en-GB", { type: "currency" });

/** `EUR · Euro`. */
export function currencyOptionLabel(code: string): string {
  return `${code} · ${currencyNames.of(code) ?? code}`;
}

/** Four decimal places when the rest are zero; otherwise all ten, including a trailing zero. */
export function shownRate(rate: string): string {
  const [whole = "0", fraction = ""] = rate.split(".");
  const digits = fraction.padEnd(10, "0").slice(0, 10);
  const tail = digits.slice(4);
  return tail.split("").every((digit) => digit === "0")
    ? `${whole}.${digits.slice(0, 4)}`
    : `${whole}.${digits}`;
}

/** The percentage `derived` differs from `reference`, one decimal, half away from zero. A whole number has none. */
export function differencePercentText(derived: string, reference: string): string {
  const derivedRate = parseRate(derived);
  const referenceRate = parseRate(reference);
  const difference =
    derivedRate > referenceRate ? derivedRate - referenceRate : referenceRate - derivedRate;
  const tenths = divideHalfAway(difference * 1000n, referenceRate);
  const whole = tenths / 10n;
  const fraction = tenths % 10n;
  return fraction === 0n ? whole.toString() : `${whole}.${fraction}`;
}

function parseRate(text: string): bigint {
  const [whole = "0", fraction = ""] = text.split(".");
  return BigInt(`${whole}${fraction.padEnd(10, "0").slice(0, 10)}`);
}

function divideHalfAway(numerator: bigint, denominator: bigint): bigint {
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  return remainder * 2n >= denominator ? quotient + 1n : quotient;
}
