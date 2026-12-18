import type { Tx } from "../db";
import type { SecurityContext } from "../security";

/** A cross rate from one currency into another on the rate's own date. */
export interface ExchangeRate {
  rate: string;
  rateDate: string;
}

/**
 * European Central Bank daily rates. `rateFor` is trusted and has no actor. `available` is true
 * once a row exists; any signed-in caller may ask.
 */
export interface ExchangeRates {
  rateFor(tx: Tx, input: { from: string; to: string; on: string }): Promise<ExchangeRate | null>;
  available(ctx: SecurityContext): Promise<boolean>;
}
