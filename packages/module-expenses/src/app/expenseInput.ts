import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import { parseCalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";

import type { ExchangeRates } from "@getbroccoli/sdk/exchangeRates";

import { categoryRepository, type ExpenseFields, type StoredExpense } from "../db";
import { MAX_TEXT_LENGTH, type VatRate } from "../domain";

import { mayWaitForRate } from "./expenseRecordType";
import { pricedReceipt } from "./foreignSpend";

/** Most people one expense may cover. */
const MAX_PEOPLE = 1000;

/** A receipt paid in another currency. The server derives the company-currency amounts. */
export interface ForeignInput {
  currency: string;
  source: "ecb_daily" | "entered_rate" | "card_statement";
  rate?: string;
  chargedTotal?: string;
}

/** An expense as its employee sends it. A foreign one sends `original` on each line and no `amount`. */
export interface ExpenseInput {
  spendDate: string;
  merchant: string;
  description: string | null;
  /** How many people it covers. Left out, 1. */
  people?: number;
  lines: readonly {
    categoryId: string;
    description: string | null;
    amount?: string;
    original?: string;
    vatRate: VatRate;
  }[];
  foreign?: ForeignInput;
}

/**
 * The expense's fields with its lines priced; refuses a future spend date or a retired or unknown
 * category. `stored` is the receipt being changed: a future date read from it may stay, and its
 * foreign lines may wait for a rate while it is a draft that never had a total.
 */
export async function expenseFields(
  tx: Tx,
  input: ExpenseInput,
  currency: string,
  exchangeRates: ExchangeRates,
  stored?: StoredExpense,
): Promise<ExpenseFields> {
  const merchant = input.merchant.trim();
  const people = input.people ?? 1;
  const refused = [
    ...(merchant === "" ? [{ field: "merchant", code: "required" }] : []),
    ...(merchant.length > MAX_TEXT_LENGTH ? [{ field: "merchant", code: "too_long" }] : []),
    ...(input.spendDate === stored?.spendDate ? [] : spendDateRefusals(input.spendDate)),
    ...(Number.isInteger(people) && people >= 1 && people <= MAX_PEOPLE
      ? []
      : [{ field: "people", code: "invalid" }]),
  ];
  if (refused.length > 0) throw invalidInput(refused);
  const mayWait = stored !== undefined && mayWaitForRate(stored);
  const priced = await pricedReceipt(tx, input, currency, exchangeRates, mayWait);
  await requireActiveCategories(tx, priced.lines);
  return {
    spendDate: input.spendDate,
    merchant,
    description: shortText(input.description, "description"),
    people,
    kind: "receipt",
    mileage: null,
    perDiem: null,
    ...priced,
  };
}

/** A spend date that is not a real day, or that is still in the future in London. */
export function spendDateRefusals(spendDate: string): { field: string; code: string }[] {
  if (!parseCalendarDate(spendDate)) return [{ field: "spendDate", code: "invalid" }];
  // The company is in the UK, so its today is London's.
  return spendDate > todayInLondon() ? [{ field: "spendDate", code: "in_future" }] : [];
}

async function requireActiveCategories(
  tx: Tx,
  lines: readonly { categoryId: string | null }[],
): Promise<void> {
  const ids = [...new Set(lines.flatMap(({ categoryId }) => (categoryId ? [categoryId] : [])))];
  const known = await categoryRepository(tx).findByIds(ids);
  const active = new Set(known.filter((category) => category.active).map(({ id }) => id));
  const refused = lines.flatMap(({ categoryId }, index) =>
    categoryId !== null && active.has(categoryId)
      ? []
      : [{ field: `lines.${index}.category`, code: "unavailable" }],
  );
  if (refused.length > 0) {
    const retired = known.filter((category) => !category.active).map(({ name }) => name);
    throw new ApplicationError(
      "INVALID_INPUT",
      `${retired.join(", ") || "This category"} can no longer be used. Choose another category.`,
      refused,
    );
  }
}

function shortText(text: string | null, field: string): string | null {
  const trimmed = text?.trim() || null;
  if ((trimmed?.length ?? 0) > MAX_TEXT_LENGTH) {
    throw invalidInput([{ field, code: "too_long" }]);
  }
  return trimmed;
}
