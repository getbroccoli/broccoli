import {
  CURRENCY_MINOR_UNITS,
  moneyAmountText as amountText,
  moneyJson,
  moneyText,
  parseMoney,
  parseMoneyAmount as parseAmount,
} from "@getbroccoli/sdk/money";

export { CURRENCY_MINOR_UNITS };

/** Every currency code the admin may choose, sorted. */
export const CURRENCY_CODES: readonly string[] = Object.freeze(
  Object.keys(CURRENCY_MINOR_UNITS).sort(),
);

/** Formats valid MoneyJson in its currency, always with its scale digits. Refuses malformed money. */
export function formatMoneyValue(value: { minor: string; currency: string }): string {
  const money = parseMoney(value);
  if (!money) throw new Error("Malformed money");
  return moneyText(money);
}

/** An amount as the plain text its input shows, always with its scale digits: "186.40". */
export function moneyAmountText({ minor, currency }: { minor: string; currency: string }): string {
  return amountText({ minor: BigInt(minor), currency });
}

/** Parses a plain decimal major-unit amount into MoneyJson. Returns null for invalid text, unsupported currency, excess precision or minor units outside signed int64. */
export function parseMoneyAmount(
  text: string,
  currency: string,
): { minor: string; currency: string } | null {
  const money = parseAmount(text, currency);
  return money && moneyJson(money);
}
