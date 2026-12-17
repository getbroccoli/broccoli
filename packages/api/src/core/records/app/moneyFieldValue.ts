import { invalidInput } from "@getbroccoli/sdk";
import { moneyJson, moneyText, parseMoney, type MoneyJson } from "@getbroccoli/sdk/money";
import type { FieldDescription } from "@getbroccoli/sdk/records";

/** A money value as MoneyJson, refusing an unknown code or one a fixed-currency field does not take. */
export function normalizeMoneyField(field: FieldDescription, value: unknown): MoneyJson {
  const money = parseMoney(value);
  if (!money) throw refuse(field, "invalid");
  if (
    field.currency !== undefined &&
    field.currency !== "company" &&
    money.currency !== field.currency
  ) {
    throw refuse(field, "invalid_currency");
  }
  return moneyJson(money);
}

/** A stored money pair's minor and currency as MoneyJson, or null when either is absent. */
export function storedMoneyField(value: unknown): MoneyJson | null {
  if (typeof value !== "object" || value === null) return null;
  const { minor, currency } = value as { minor?: unknown; currency?: unknown };
  if (minor === null || minor === undefined || typeof currency !== "string") return null;
  if (typeof minor !== "bigint" && typeof minor !== "number" && typeof minor !== "string") {
    return null;
  }
  const money = parseMoney({ minor: String(minor), currency });
  return money ? moneyJson(money) : null;
}

/** Whether two MoneyJson values hold the same currency and minor units. */
export function sameMoneyField(before: unknown, after: unknown): boolean {
  const left = parseMoney(before);
  const right = parseMoney(after);
  if (!left || !right) return before === after;
  return left.minor === right.minor && left.currency === right.currency;
}

/** A money value as history keeps it: its currency text, or null for none. */
export function moneyHistoryText(value: unknown): string | null {
  const money = parseMoney(value);
  return money ? moneyText(money) : null;
}

function refuse(field: FieldDescription, code: string): Error {
  return invalidInput([{ field: field.name, code }]);
}
