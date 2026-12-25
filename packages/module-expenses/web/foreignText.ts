import { divideHalfAway, parseRate } from "@getbroccoli/web-sdk/format";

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
  const referenceRate = parseRate(reference);
  const tenths = divideHalfAway((parseRate(derived) - referenceRate) * 1000n, referenceRate);
  const percent = Math.abs(Number(tenths)) / 10;
  return percent.toString();
}
