import { ApplicationError } from "@getbroccoli/sdk";
import { divideHalfAway } from "@getbroccoli/sdk/money";

import { sum } from "./sum";

/** A line's money: its full amount, and what it pays when a limit cut it at claiming, else null. */
export interface PayingLine {
  amountMinor: bigint;
  paysMinor: bigint | null;
}

/** What these lines pay together. `cuts` holds what limits leave of lines not claimed yet. */
export function paysTotal(
  lines: readonly (PayingLine & { id: string })[],
  cuts: ReadonlyMap<string, bigint> = new Map(),
): bigint {
  return sum(lines.map((line) => cuts.get(line.id) ?? linePays(line)));
}

export function linePays({ amountMinor, paysMinor }: PayingLine): bigint {
  return paysMinor ?? amountMinor;
}

/** The VAT inside what a line pays: all of it, or its share of a cut line, half a minor unit rounded up. */
export function linePaysVat(line: PayingLine & { vatMinor: bigint }): bigint {
  const { vatMinor, amountMinor, paysMinor } = line;
  if (paysMinor === null) return vatMinor;
  return divideHalfAway(vatMinor * paysMinor, amountMinor);
}

/** Where a decided claim goes: to be paid, or closed when what was approved pays nothing. */
export function decidedClaimStatus(approvedMinor: bigint): "to_pay" | "closed" {
  return approvedMinor > 0n ? "to_pay" : "closed";
}

/** The one currency a claim's expenses share. INVALID_INPUT when they differ. */
export function claimCurrency([first, ...rest]: readonly { totalCurrency: string }[]):
  string | undefined {
  if (rest.some(({ totalCurrency }) => totalCurrency !== first?.totalCurrency)) {
    const message = "These expenses are in different currencies. Claim each currency on its own.";
    throw new ApplicationError("INVALID_INPUT", message, [
      { field: "expenseIds", code: "currencies_differ" },
    ]);
  }
  return first?.totalCurrency;
}
