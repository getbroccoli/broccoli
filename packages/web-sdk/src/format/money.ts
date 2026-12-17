// shortcut: ISO scales duplicated across the SDK boundary, replace when a browser-safe shared package exists.
const SCALE_GROUPS: readonly (readonly [number, string])[] = [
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
  SCALE_GROUPS.reduce<Record<string, number>>((units, [scale, codes]) => {
    for (const code of codes.split(" ")) units[code] = scale;
    return units;
  }, {}),
);

/** Every currency code the admin may choose, sorted. */
export const CURRENCY_CODES: readonly string[] = Object.freeze(
  Object.keys(CURRENCY_MINOR_UNITS).sort(),
);

const MIN_INT64 = -(1n << 63n);
const MAX_INT64 = (1n << 63n) - 1n;
const INTEGER_MINOR = /^(?:0|-?[1-9]\d{0,18})$/;
const AMOUNT_TEXT = /^(-?)(\d+)(?:\.(\d+))?$/;
const CURRENCY_FORMAT: Record<string, Intl.NumberFormat> = {};

/** Formats valid MoneyJson in its currency, always with its scale digits. Refuses malformed money. */
export function formatMoneyValue({ minor, currency }: { minor: string; currency: string }): string {
  const scale = scaleOf(currency);
  if (scale === undefined) throw new Error("Unsupported currency");
  if (typeof minor !== "string" || minor.length > 20 || !INTEGER_MINOR.test(minor)) {
    throw new Error("Invalid minor units");
  }
  const amount = BigInt(minor);
  if (amount < MIN_INT64 || amount > MAX_INT64) throw new Error("Minor units exceed int64");
  const negative = amount < 0n;
  const absolute = negative ? -amount : amount;
  const unit = 10n ** BigInt(scale);
  const whole = absolute / unit;
  const fraction = scale === 0 ? "" : (absolute % unit).toString().padStart(scale, "0");
  const shownWhole = negative && whole === 0n ? 1n : whole;
  return formatterOf(currency, scale)
    .formatToParts(negative ? -shownWhole : shownWhole)
    .map((part) => {
      if (part.type === "fraction") return fraction;
      if (part.type === "integer" && negative && whole === 0n) return "0";
      return part.value;
    })
    .join("");
}

/** Parses a plain decimal major-unit amount into MoneyJson. Returns null for invalid text, unsupported currency, excess precision or minor units outside signed int64. */
export function parseMoneyAmount(
  text: string,
  currency: string,
): { minor: string; currency: string } | null {
  const scale = scaleOf(currency);
  if (scale === undefined || typeof text !== "string") return null;
  const match = AMOUNT_TEXT.exec(text);
  if (!match) return null;
  const [, sign, whole, fraction = ""] = match;
  if (fraction.length > scale) return null;
  const significantWhole = whole!.replace(/^0+/, "");
  if (significantWhole.length + scale > 19) return null;
  const digits = `${significantWhole}${fraction.padEnd(scale, "0")}`;
  const amount = BigInt(digits) * (sign === "-" ? -1n : 1n);
  if (amount < MIN_INT64 || amount > MAX_INT64) return null;
  return { minor: amount.toString(), currency };
}

function scaleOf(currency: string): number | undefined {
  if (typeof currency === "string" && Object.hasOwn(CURRENCY_MINOR_UNITS, currency)) {
    return CURRENCY_MINOR_UNITS[currency];
  }
}

function formatterOf(currency: string, scale: number): Intl.NumberFormat {
  const cached = CURRENCY_FORMAT[`${currency}:${scale}`];
  if (cached) return cached;
  const formatter = new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
    currencyDisplay: currency === "JPY" ? "narrowSymbol" : "symbol",
    minimumFractionDigits: scale,
    maximumFractionDigits: scale,
  });
  CURRENCY_FORMAT[`${currency}:${scale}`] = formatter;
  return formatter;
}
