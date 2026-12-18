import { invalidInput, parseUuid } from "@getbroccoli/sdk";
import { todayInLondon } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import { parseMoneyAmount } from "@getbroccoli/sdk/money";

import { categoryRepository, type ExpenseFields } from "../db";
import { type LineInput, priceLines, type VatRate } from "../domain";

/** Most characters of a merchant, a place, a purpose or a description. */
export const MAX_TEXT_LENGTH = 200;

/** An expense as its employee sends it: amounts as text in the company currency, such as "12.50". */
export interface ExpenseInput {
  spendDate: string;
  merchant: string;
  description: string | null;
  lines: readonly {
    categoryId: string;
    description: string | null;
    amount: string;
    vatRate: VatRate;
  }[];
}

/** The expense's fields with its lines priced; refuses a future spend date or a retired or unknown category. */
export async function expenseFields(
  tx: Tx,
  input: ExpenseInput,
  currency: string,
): Promise<ExpenseFields> {
  const merchant = input.merchant.trim();
  const refused = [
    ...(merchant === "" ? [{ field: "merchant", code: "required" }] : []),
    ...(merchant.length > MAX_TEXT_LENGTH ? [{ field: "merchant", code: "too_long" }] : []),
    ...spendDateRefusals(input.spendDate),
  ];
  if (refused.length > 0) throw invalidInput(refused);
  const priced = priceLines(parsedLines(input.lines, currency));
  await requireActiveCategories(tx, priced.lines);
  return {
    spendDate: input.spendDate,
    merchant,
    description: shortText(input.description, "description"),
    totalMinor: priced.totalMinor,
    totalCurrency: currency,
    kind: "receipt",
    mileage: null,
    lines: priced.lines.map((line) => ({
      ...line,
      miles: null,
      ratePence: null,
      taxableMinor: 0n,
    })),
  };
}

/** A spend date that is not a real day, or that is still in the future in London. */
export function spendDateRefusals(spendDate: string): { field: string; code: string }[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(spendDate) || Number.isNaN(Date.parse(spendDate))) {
    return [{ field: "spendDate", code: "invalid" }];
  }
  // The company is in the UK, so its today is London's.
  return spendDate > todayInLondon() ? [{ field: "spendDate", code: "in_future" }] : [];
}

function parsedLines(lines: ExpenseInput["lines"], currency: string): LineInput[] {
  const refused: { field: string; code: string }[] = [];
  const parsed = lines.map((line, index) => {
    const amount = parseMoneyAmount(line.amount, currency);
    if (!amount) refused.push({ field: `lines.${index}.amount`, code: "invalid" });
    return {
      categoryId: parseUuid(line.categoryId) ?? "",
      description: shortText(line.description, `lines.${index}.description`),
      amountMinor: amount?.minor ?? 0n,
      vatRate: line.vatRate,
    };
  });
  if (refused.length > 0) throw invalidInput(refused);
  return parsed;
}

async function requireActiveCategories(tx: Tx, lines: readonly LineInput[]): Promise<void> {
  const ids = [...new Set(lines.map(({ categoryId }) => categoryId).filter(Boolean))];
  const active = new Set(
    (await categoryRepository(tx).findByIds(ids)).filter((c) => c.active).map(({ id }) => id),
  );
  const refused = lines.flatMap(({ categoryId }, index) =>
    active.has(categoryId) ? [] : [{ field: `lines.${index}.category`, code: "unavailable" }],
  );
  if (refused.length > 0) throw invalidInput(refused);
}

function shortText(text: string | null, field: string): string | null {
  const trimmed = text?.trim() || null;
  if ((trimmed?.length ?? 0) > MAX_TEXT_LENGTH) {
    throw invalidInput([{ field, code: "too_long" }]);
  }
  return trimmed;
}
