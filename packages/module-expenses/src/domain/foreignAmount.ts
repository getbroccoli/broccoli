import { formatRate, parseRate } from "@getbroccoli/sdk/exchangeRates";
import { divideHalfAway } from "@getbroccoli/sdk/money";

import { sum } from "./sum";

/** Where a foreign amount's rate came from. Stored the same way as the expense. */
export type ForeignRateSource = "ecb_daily" | "entered_rate" | "card_statement";

/**
 * What a card charged, shared over a receipt's lines by their foreign amounts. Each line rounds
 * alone and gets at least a penny; pennies left over go to or come from the largest line, so the
 * lines add up to the charge. A charge below a penny a line leaves one at zero, which is refused.
 */
export function shareCharged(chargedMinor: bigint, foreignMinors: readonly bigint[]): bigint[] {
  const foreignTotal = sum(foreignMinors);
  const shares = foreignMinors.map((minor) => {
    const share = divideHalfAway(chargedMinor * minor, foreignTotal);
    return minor > 0n && share === 0n ? 1n : share;
  });
  let left = chargedMinor - sum(shares);
  while (left !== 0n) {
    const penny = left > 0n ? 1n : -1n;
    const largest = shares.reduce((at, share, index) => (share > shares[at]! ? index : at), 0);
    shares[largest]! += penny;
    left -= penny;
  }
  return shares;
}

/** A usable rate as stored and shown: ten decimal places. */
export function tenPlaces(rate: string): string {
  return formatRate(parseRate(rate));
}
