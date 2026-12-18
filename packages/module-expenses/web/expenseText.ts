import { parseMoneyAmount, weekdayDay } from "@getbroccoli/web-sdk/format";

import type { ExpenseVatRate } from "./__generated__/graphql";
import { t } from "./i18n";

/** Money as the API sends it: minor units as text, in a currency. */
export type Money = { minor: string; currency: string };

// shortcut: the server's VAT percentages and rounding repeated for the live sum; move both to the SDK when a second module needs them.
const VAT_PERCENT: Record<ExpenseVatRate, bigint> = {
  STANDARD_20: 20n,
  REDUCED_5: 5n,
  ZERO_RATED: 0n,
  NO_VAT: 0n,
};

/** The total and VAT of lines as typed, for "Lines add up to"; null while an amount is not above 0. */
export function linesSum(
  lines: readonly { amount: string; vatRate: ExpenseVatRate }[],
  currency: string,
): { total: Money; vat: Money } | null {
  const minors = lines.map(({ amount }) => {
    const money = parseMoneyAmount(amount.trim(), currency);
    return money ? BigInt(money.minor) : null;
  });
  if (minors.some((minor) => minor === null || minor <= 0n)) return null;
  let total = 0n;
  let vat = 0n;
  lines.forEach(({ vatRate }, index) => {
    const gross = minors[index]!;
    const percent = VAT_PERCENT[vatRate];
    total += gross;
    vat += (gross * percent * 2n + 100n + percent) / (2n * (100n + percent));
  });
  return { total: { minor: `${total}`, currency }, vat: { minor: `${vat}`, currency } };
}

/** What the selected expenses add up to; null with nothing selected. */
export function selectedTotal(
  rows: readonly { id: string; total: Money }[],
  selectedIds: ReadonlySet<string>,
): Money | null {
  const picked = rows.filter(({ id }) => selectedIds.has(id));
  if (picked.length === 0) return null;
  const minor = picked.reduce((sum, { total }) => sum + BigInt(total.minor), 0n);
  return { minor: `${minor}`, currency: picked[0]!.total.currency };
}

/** An expense's categories, each once, in line order. */
export function categoryText(lines: readonly { category: { name: string } }[]): string {
  return [...new Set(lines.map(({ category }) => category.name))].join(", ");
}

/** A claim's title, or "Claim of Wed 9 Dec" without one. */
export function claimTitle(claim: { title?: string | null; submittedAt: string }): string {
  return claim.title ?? t("expenses.claimOf", { date: weekdayDay(claim.submittedAt.slice(0, 10)) });
}
