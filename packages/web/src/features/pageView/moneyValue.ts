import { CURRENCY_MINOR_UNITS, formatMoneyValue } from "@getbroccoli/web-sdk/format";

/** A money value in a form or record: minor units as an integer string and ISO 4217 currency. */
export type MoneyValue = { minor: string; currency: string };

/** A record or form value as money, or null when it is not a money object. */
export function moneyValueOf(value: unknown): MoneyValue | null {
  if (typeof value !== "object" || value === null) return null;
  const { minor, currency } = value as { minor?: unknown; currency?: unknown };
  return typeof minor === "string" && typeof currency === "string" ? { minor, currency } : null;
}

/** Whether this money value holds an exact integer amount. */
export function hasMoneyAmount(value: MoneyValue | null): value is MoneyValue {
  if (!value || !Object.hasOwn(CURRENCY_MINOR_UNITS, value.currency)) return false;
  const { minor } = value;
  if (minor.length > 20 || !/^(?:0|-?[1-9]\d{0,18})$/.test(minor)) return false;
  const amount = BigInt(minor);
  return amount >= -(1n << 63n) && amount < 1n << 63n;
}

/** Money shown in its own currency, or null when it is not a valid formatted value. */
export function moneyTextOf(value: unknown): string | null {
  const money = moneyValueOf(value);
  return hasMoneyAmount(money) ? formatMoneyValue(money) : null;
}

/** A money value as the plain amount text its input shows, or empty for no amount. */
export function moneyAmountTextOf(value: MoneyValue | null): string {
  if (!hasMoneyAmount(value)) return "";
  const scale = CURRENCY_MINOR_UNITS[value.currency];
  if (scale === undefined) return "";
  const amount = BigInt(value.minor);
  const negative = amount < 0n;
  const absolute = negative ? -amount : amount;
  const unit = 10n ** BigInt(scale);
  const whole = absolute / unit;
  const fraction = scale === 0 ? "" : `.${(absolute % unit).toString().padStart(scale, "0")}`;
  return `${negative ? "-" : ""}${whole}${fraction}`;
}
