import type { SecurityContext } from "../security";

/** An exact amount in the currency's minor unit (pence for GBP). In-memory arithmetic can exceed the wire range. */
export interface Money {
  minor: bigint;
  currency: string;
}

/** An exact amount for records and saves. The signed 64-bit minor units travel as decimal text. */
export interface MoneyJson {
  minor: string;
  currency: string;
}

/** The company currency new amounts start in; any signed-in caller or Broccoli itself may read it. */
export interface CompanyCurrency {
  read(ctx: SecurityContext): Promise<string>;
}

const SCALES: readonly (readonly [number, string])[] = [
  [0, "BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF"],
  [
    2,
    "AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BMD BND BOB BOV BRL BSD BTN BWP BYN BZD CAD CDF CHE CHF CHW CNY COP COU CRC CUC CUP CVE CZK DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GTQ GYD HKD HNL HRK HTG HUF IDR ILS INR IRR JMD KES KGS KHR KPW KYD KZT LAK LBP LKR LRD LSL MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MXV MYR MZN NAD NGN NIO NOK NPR NZD PAB PEN PGK PHP PKR PLN QAR RON RSD RUB SAR SBD SCR SDG SEK SGD SHP SLE SLL SOS SRD SSP STN SVC SYP SZL THB TJS TMT TOP TRY TTD TWD TZS UAH USD USN UYU UZS VED VES WST XCD XCG YER ZAR ZMW ZWG ZWL",
  ],
  [3, "BHD IQD JOD KWD LYD OMR TND"],
  [4, "CLF UYW"],
];

/** The minor-unit digits of each supported ISO 4217 currency. */
export const CURRENCY_MINOR_UNITS: Readonly<Record<string, number>> = Object.freeze(
  Object.fromEntries(
    SCALES.flatMap(([scale, codes]) => codes.split(" ").map((code) => [code, scale] as const)),
  ),
);

const MIN_INT64 = -(1n << 63n);
const MAX_INT64 = (1n << 63n) - 1n;
const INTEGER_MINOR = /^(?:0|-?[1-9]\d{0,18})$/;
const DECIMAL_TEXT = /^(-?)(\d+)(?:\.(\d+))?$/;
const formatters = new Map<string, Intl.NumberFormat>();

/** The ISO 4217 code when the table supports it, or null. */
export function parseCurrencyCode(text: unknown): string | null {
  return typeof text === "string" && Object.hasOwn(CURRENCY_MINOR_UNITS, text) ? text : null;
}

/** Reads MoneyJson back into exact money, or null when any part is malformed. */
export function parseMoney(value: unknown): Money | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { minor, currency } = value as { minor?: unknown; currency?: unknown };
  const code = parseCurrencyCode(currency);
  if (!code || typeof minor !== "string" || minor.length > 20 || !INTEGER_MINOR.test(minor)) {
    return null;
  }
  const amount = BigInt(minor);
  return fitsWireRange(amount) ? { minor: amount, currency: code } : null;
}

/** Serializes money with a supported currency and signed 64-bit minor units, or throws. */
export function moneyJson(money: Money): MoneyJson {
  const { minor, currency } = money;
  if (!parseCurrencyCode(currency)) throw new Error("Unsupported currency");
  if (typeof minor !== "bigint" || !fitsWireRange(minor)) {
    throw new Error("Money needs signed 64-bit minor units");
  }
  return { minor: minor.toString(), currency };
}

/** Parses a plain decimal major-unit amount. Returns null for invalid text, unsupported currency, excess precision or minor units outside signed int64. */
export function parseMoneyAmount(text: string, currency: string): Money | null {
  const code = parseCurrencyCode(currency);
  if (!code || typeof text !== "string") return null;
  const match = DECIMAL_TEXT.exec(text);
  if (!match) return null;
  const [, sign, whole, fraction = ""] = match;
  const scale = CURRENCY_MINOR_UNITS[code]!;
  if (fraction.length > scale) return null;
  const major = whole!.replace(/^0+(?=\d)/, "");
  if (major.length + scale > 19) return null;
  const amount = BigInt(`${sign}${major}${fraction.padEnd(scale, "0")}`);
  return fitsWireRange(amount) ? { minor: amount, currency: code } : null;
}

function fitsWireRange(amount: bigint): boolean {
  return amount >= MIN_INT64 && amount <= MAX_INT64;
}

/** The plain decimal amount, always with the currency's scale digits, for CSV. */
export function moneyAmountText({ minor, currency }: Money): string {
  const scale = scaleOf(currency);
  const negative = minor < 0n;
  const absolute = negative ? -minor : minor;
  const unit = 10n ** BigInt(scale);
  const whole = absolute / unit;
  const fraction = scale === 0 ? "" : `.${(absolute % unit).toString().padStart(scale, "0")}`;
  return `${negative ? "-" : ""}${whole}${fraction}`;
}

/** The amount as en-GB currency text, always with the currency's scale digits: "£186.40". */
export function moneyText({ minor, currency }: Money): string {
  const scale = scaleOf(currency);
  const negative = minor < 0n;
  const absolute = negative ? -minor : minor;
  const unit = 10n ** BigInt(scale);
  const whole = absolute / unit;
  const fraction = scale === 0 ? "" : (absolute % unit).toString().padStart(scale, "0");
  const shownWhole = negative && whole === 0n ? 1n : whole;
  const parts = formatterFor(currency, scale).formatToParts(negative ? -shownWhole : shownWhole);
  return parts
    .map((part) => {
      if (part.type === "fraction") return fraction;
      if (part.type === "integer" && negative && whole === 0n) return "0";
      return part.value;
    })
    .join("");
}

/** Adds money in the same currency; mixed currencies are a programmer error. */
export function addMoney(a: Money, b: Money): Money {
  requireSameCurrency(a, b, "added");
  return { minor: a.minor + b.minor, currency: a.currency };
}

/** Subtracts money in the same currency; mixed currencies are a programmer error. */
export function subtractMoney(a: Money, b: Money): Money {
  requireSameCurrency(a, b, "subtracted");
  return { minor: a.minor - b.minor, currency: a.currency };
}

/** Multiplies money by a decimal rate, rounding half away from zero. */
export function multiplyMoney(money: Money, rate: string): Money {
  const match = typeof rate === "string" && DECIMAL_TEXT.exec(rate);
  if (!match) throw new Error("Money cannot be multiplied by an invalid rate");
  const [, sign, whole, fraction = ""] = match;
  const multiplier = BigInt(`${sign}${whole}${fraction}`);
  const minor = divideHalfAway(money.minor * multiplier, 10n ** BigInt(fraction.length));
  return { minor, currency: money.currency };
}

/** `numerator / denominator` as a whole number, half away from zero. */
export function divideHalfAway(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n !== denominator < 0n;
  const dividend = numerator < 0n ? -numerator : numerator;
  const divisor = denominator < 0n ? -denominator : denominator;
  const rounded = (dividend * 2n + divisor) / (divisor * 2n);
  return negative ? -rounded : rounded;
}

/** Splits money into whole parts whose exact sum is the original; leftover minor units go to the first parts. */
export function splitMoney(money: Money, parts: number): Money[] {
  if (!Number.isInteger(parts) || parts < 1) {
    throw new Error("Money can be split only into a positive whole number of parts");
  }
  const count = BigInt(parts);
  const negative = money.minor < 0n;
  const absolute = negative ? -money.minor : money.minor;
  const base = absolute / count;
  const remainder = absolute % count;
  return Array.from({ length: parts }, (_, index) => {
    const share = base + (BigInt(index) < remainder ? 1n : 0n);
    return { minor: negative ? -share : share, currency: money.currency };
  });
}

/** One subtotal per currency in first-seen order, never converted. */
export function totalsByCurrency(values: readonly Money[]): Money[] {
  const totals = new Map<string, bigint>();
  for (const { minor, currency } of values) {
    totals.set(currency, (totals.get(currency) ?? 0n) + minor);
  }
  return [...totals].map(([currency, minor]) => ({ minor, currency }));
}

function scaleOf(currency: string): number {
  const scale = parseCurrencyCode(currency) ? CURRENCY_MINOR_UNITS[currency] : undefined;
  if (scale === undefined) throw new Error("Money has an unsupported currency");
  return scale;
}

function requireSameCurrency(a: Money, b: Money, action: "added" | "subtracted"): void {
  if (a.currency !== b.currency) {
    throw new Error(`Money in different currencies cannot be ${action}`);
  }
}

function formatterFor(currency: string, scale: number): Intl.NumberFormat {
  const key = `${currency}:${scale}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency,
      currencyDisplay: currency === "JPY" ? "narrowSymbol" : "symbol",
      minimumFractionDigits: scale,
      maximumFractionDigits: scale,
    });
    formatters.set(key, formatter);
  }
  return formatter;
}
