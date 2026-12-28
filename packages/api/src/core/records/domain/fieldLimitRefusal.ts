import type { FieldError } from "@getbroccoli/sdk";
import { CURRENCY_MINOR_UNITS, parseMoney } from "@getbroccoli/sdk/money";
import type { FieldDescription } from "@getbroccoli/sdk/records";

/** The refusal of a normalized value past its field's limits, or null when it is within them. */
export function fieldLimitRefusal(field: FieldDescription, value: unknown): FieldError | null {
  const maxLength = maxLengthOf(field);
  if (typeof value === "string" && maxLength !== null && value.length > maxLength) {
    const message = `${field.label} can have at most ${maxLength.toLocaleString("en-GB")} characters.`;
    return { field: field.name, code: "too_long", message };
  }
  if (isInRange(field, value)) return null;
  return {
    field: field.name,
    code: "invalid",
    message: `${field.label} must be ${rangeText(field)}.`,
  };
}

/** The most characters a field holds, or null when it is no text or has no limit. */
export function maxLengthOf({ kind, maxLength }: FieldDescription): number | null {
  if (kind !== "text" && kind !== "markdown") return null;
  return maxLength ?? (kind === "markdown" ? MAX_MARKDOWN_LENGTH : null);
}

/**
 * Most characters a Markdown field holds when it names no limit; the editor in `web-sdk` stops at
 * the same number.
 */
const MAX_MARKDOWN_LENGTH = 20_000;

function isInRange({ kind, min, max, integer }: FieldDescription, value: unknown): boolean {
  if (kind === "number" && typeof value === "number") {
    if (integer && !Number.isInteger(value)) return false;
    return (min === undefined || value >= min) && (max === undefined || value <= max);
  }
  const money = kind === "money" ? parseMoney(value) : null;
  if (!money) return true;
  const minorOf = (units: number) =>
    BigInt(units) * 10n ** BigInt(CURRENCY_MINOR_UNITS[money.currency] ?? 2);
  return (
    (min === undefined || money.minor >= minorOf(min)) &&
    (max === undefined || money.minor <= minorOf(max))
  );
}

function rangeText({ min, max, integer }: FieldDescription): string {
  const range = min !== undefined && max !== undefined ? `from ${min} to ${max}` : openRange();
  if (!integer) return range;
  if (min !== undefined && max !== undefined) return `a whole number ${range}`;
  return range ? `a whole number, ${range}` : "a whole number";

  function openRange(): string {
    if (min !== undefined) return `${min} or more`;
    return max === undefined ? "" : `${max} or less`;
  }
}
