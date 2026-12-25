import { formatRate, parseRate } from "@getbroccoli/sdk/exchangeRates";
import { divideHalfAway } from "@getbroccoli/sdk/money";
import { CURRENCY_MINOR_UNITS } from "@getbroccoli/sdk/money";

const ONE_PER_EUR = parseRate("1");

/** One stored European Central Bank rate: units of `currency` for one euro. */
export interface EuroRateRow {
  currency: string;
  date: string;
  perEur: string;
}

/** The cross rate the rows hold, or null when a needed rate is missing. */
export function rateFor(
  rows: readonly EuroRateRow[],
  input: { from: string; to: string; on: string },
): { rate: string; rateDate: string } | null {
  const { from, to, on } = input;
  if (!known(from) || !known(to)) return null;
  if (from === to) return { rate: formatRate(ONE_PER_EUR), rateDate: on };
  const rateDate = rateDateFor(rows, needed(from, to), on);
  if (!rateDate) return null;
  return { rate: crossRate(rows, from, to, rateDate), rateDate };
}

function known(currency: string): boolean {
  return Object.hasOwn(CURRENCY_MINOR_UNITS, currency);
}

function needed(from: string, to: string): string[] {
  return [from, to].filter((currency) => currency !== "EUR");
}

/**
 * The latest date on or before `on` that holds every needed currency. A day after the newest such
 * date uses that date even when it is more than seven days back. A later complete date blocks that
 * fallback; a later row that misses a needed currency does not.
 */
function rateDateFor(
  rows: readonly EuroRateRow[],
  currencies: readonly string[],
  on: string,
): string | null {
  const complete = completeDates(rows, currencies);
  if (complete.length === 0) return null;
  const newest = complete[complete.length - 1]!;
  if (on > newest) return newest;
  const earliest = shiftDate(on, -7);
  const inWindow = complete.filter((date) => date >= earliest && date <= on);
  return inWindow[inWindow.length - 1] ?? null;
}

function completeDates(rows: readonly EuroRateRow[], currencies: readonly string[]): string[] {
  const byDate = new Map<string, Set<string>>();
  for (const row of rows) {
    const held = byDate.get(row.date) ?? new Set();
    held.add(row.currency);
    byDate.set(row.date, held);
  }
  return [...byDate.keys()]
    .filter((date) => currencies.every((currency) => byDate.get(date)?.has(currency)))
    .sort();
}

function crossRate(rows: readonly EuroRateRow[], from: string, to: string, date: string): string {
  const toPerEur = perEur(rows, to, date);
  const fromPerEur = perEur(rows, from, date);
  return formatRate(divideHalfAway(toPerEur * ONE_PER_EUR, fromPerEur));
}

function perEur(rows: readonly EuroRateRow[], currency: string, date: string): bigint {
  if (currency === "EUR") return ONE_PER_EUR;
  const row = rows.find((candidate) => candidate.currency === currency && candidate.date === date);
  return parseRate(row?.perEur ?? "0");
}

function shiftDate(day: string, days: number): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year!, (month ?? 1) - 1, (date ?? 1) + days)).toISOString().slice(0, 10);
}
