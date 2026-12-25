import { formatRate, parseRate } from "@getbroccoli/sdk/exchangeRates";
import { CURRENCY_MINOR_UNITS } from "@getbroccoli/sdk/money";

import { xmlParser } from "../../../utils";

/** One positive rate the daily history keeps. */
export interface ParsedEuroRate {
  currency: string;
  date: string;
  perEur: string;
}

/** The daily history's kept rates: known currencies, not euro, and a positive rate. The first of a day wins. */
export function parseEcbHistory(xml: string): ParsedEuroRate[] {
  const parser = xmlParser();
  const rates: ParsedEuroRate[] = [];
  const seen = new Set<string>();
  let day: string | null = null;
  parser.on("error", (error) => {
    throw error;
  });
  parser.on("openTag", (name, attributes) => {
    if (localName(name) !== "Cube") return;
    const attrs = named(attributes());
    if (attrs.time) day = attrs.time;
    if (!day || !attrs.currency || !attrs.rate || !keep(attrs.currency, attrs.rate)) return;
    const key = `${day}:${attrs.currency}`;
    if (seen.has(key)) return;
    seen.add(key);
    rates.push({ currency: attrs.currency, date: day, perEur: formatRate(parseRate(attrs.rate)) });
  });
  parser.parse(xml);
  return rates;
}

function keep(currency: string, rate: string): boolean {
  return currency !== "EUR" && Object.hasOwn(CURRENCY_MINOR_UNITS, currency) && positive(rate);
}

function positive(rate: string): boolean {
  return /^\d+(\.\d+)?$/.test(rate) && /[1-9]/.test(rate);
}

function named(attributes: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(attributes).map(([key, value]) => [localName(key), value]),
  );
}

function localName(name: string): string {
  return name.slice(name.indexOf(":") + 1);
}
