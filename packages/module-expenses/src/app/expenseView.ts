import type { Money } from "@getbroccoli/sdk/money";

import type { StoredExpense, StoredLine } from "../db";
import type { VatRate } from "../domain";

/** An expense line as screens show it. */
export interface LineView {
  id: string;
  expenseId: string;
  position: number;
  categoryId: string;
  description: string | null;
  amount: Money;
  vatRate: VatRate;
  vat: Money;
}

/** An expense with its lines and the VAT they hold. */
export interface ExpenseView extends Omit<StoredExpense, "totalMinor" | "totalCurrency"> {
  total: Money;
  vat: Money;
  lines: LineView[];
}

/** The expense with these of its lines, in their stored order. */
export function expenseView(expense: StoredExpense, lines: readonly StoredLine[]): ExpenseView {
  const { totalMinor, totalCurrency: currency, ...fields } = expense;
  const money = (minor: bigint): Money => ({ minor, currency });
  return {
    ...fields,
    total: money(totalMinor),
    vat: money(lines.reduce((sum, { vatMinor }) => sum + vatMinor, 0n)),
    lines: lines.map(({ amountMinor, vatMinor, ...line }) => ({
      ...line,
      amount: money(amountMinor),
      vat: money(vatMinor),
    })),
  };
}
