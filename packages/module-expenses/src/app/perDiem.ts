import { invalidInput, parseUuid } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { ExchangeRates } from "@getbroccoli/sdk/exchangeRates";
import type { Money } from "@getbroccoli/sdk/money";

import type { ExpenseFields } from "../db";
import {
  MAX_PER_DIEM_DAYS,
  PER_DIEM_MEALS,
  type PerDiemMeal,
  perDiemPeriods,
  type PerDiemRule,
} from "../domain";
import { MAX_TEXT_LENGTH, spendDateRefusals } from "./expenseInput";
import { type PerDiemConversion, pricePeriods, type Trip } from "./perDiemPricing";

/** The meals and place of one 24-hour period. A null place is the UK. */
export interface PerDiemDayInput {
  placeId: string | null;
  meals: readonly string[];
}

/** A trip as its employee sends it. Times are local "YYYY-MM-DDTHH:mm"; `days` overrides each period. */
export interface PerDiemInput extends PerDiemDayInput {
  description: string | null;
  leaveAt: string;
  returnAt: string;
  days?: readonly PerDiemDayInput[] | null;
}

/** One priced period, as a screen reads it. */
export interface PerDiemQuoteLineView {
  start: string;
  end: string;
  placeId: string | null;
  meals: PerDiemMeal[];
  amount: Money;
  taxable: Money;
  /** The place's own currency amount, when it differs from the company currency. */
  original: Money | null;
  /** How the amount was made, at the company's rates in the place's currency. */
  parts: PerDiemQuotePartView[];
}

export interface PerDiemQuotePartView {
  rule: PerDiemRule;
  meal: PerDiemMeal | null;
  amount: Money;
}

export interface PerDiemQuoteView {
  lines: PerDiemQuoteLineView[];
  total: Money;
  conversions: PerDiemConversion[];
}

/** Prices a trip as a save would store it. */
export async function perDiemFields(
  db: Tx,
  exchangeRates: ExchangeRates,
  input: PerDiemInput,
  currency: string,
): Promise<ExpenseFields> {
  const trip = parseTrip(input);
  const { periods: priced } = await pricePeriods(db, exchangeRates, trip, currency);
  return {
    spendDate: trip.leaveAt.slice(0, 10),
    merchant: null,
    description: trip.description,
    totalMinor: sum(priced.map(({ amountMinor }) => amountMinor)),
    totalCurrency: currency,
    kind: "per_diem",
    mileage: null,
    perDiem: {
      leaveAt: trip.leaveAt,
      returnAt: trip.returnAt,
      placeId: trip.placeId,
      meals: trip.meals,
    },
    lines: priced.map((line, index) => ({
      position: index + 1,
      categoryId: null,
      description: null,
      amountMinor: line.amountMinor,
      vatRate: "no_vat" as const,
      vatMinor: 0n,
      miles: null,
      ratePence: null,
      taxableMinor: line.taxableMinor,
      originalMinor: line.original?.minor ?? null,
      originalCurrency: line.original?.currency ?? null,
      meals: line.meals,
      perDiemPlaceId: line.placeId,
    })),
    foreignCurrency: null,
    foreignTotalMinor: null,
    foreignRate: null,
    foreignSource: null,
    foreignRateDate: null,
    foreignFlag: null,
  };
}

/** The same prices a save would store, without writing. */
export async function perDiemQuoteFor(
  db: Tx,
  exchangeRates: ExchangeRates,
  input: PerDiemInput,
  currency: string,
): Promise<PerDiemQuoteView> {
  const { periods: priced, conversions } = await pricePeriods(
    db,
    exchangeRates,
    parseTrip(input),
    currency,
  );
  const money = (minor: bigint): Money => ({ minor, currency });
  return {
    lines: priced.map((line) => ({
      start: line.period.start,
      end: line.period.end,
      placeId: line.placeId,
      meals: line.meals,
      amount: money(line.amountMinor),
      taxable: money(line.taxableMinor),
      original: line.original,
      parts: line.parts.map(({ rule, meal, minor }) => ({
        rule,
        meal,
        amount: { minor, currency: line.placeCurrency },
      })),
    })),
    total: money(sum(priced.map(({ amountMinor }) => amountMinor))),
    conversions,
  };
}

function parseTrip(input: PerDiemInput): Trip {
  const description = input.description?.trim() || null;
  const placeId = parsePlace(input.placeId);
  const meals = parseMeals(input.meals);
  const timesValid = isLocalMinute(input.leaveAt) && isLocalMinute(input.returnAt);
  const periods = timesValid ? perDiemPeriods(input.leaveAt, input.returnAt) : [];
  const days = input.days?.map((day) => ({
    placeId: parsePlace(day.placeId),
    meals: parseMeals(day.meals),
  }));
  const refused = [
    ...((description?.length ?? 0) > MAX_TEXT_LENGTH
      ? [{ field: "description", code: "too_long" }]
      : []),
    ...(timesValid ? dateRefusals(input) : [{ field: "leaveAt", code: "invalid" }]),
    ...(timesValid && periods.length === 0 ? [{ field: "returnAt", code: "before_leave" }] : []),
    ...(periods.length > MAX_PER_DIEM_DAYS ? [{ field: "returnAt", code: "too_long" }] : []),
    ...(placeId === undefined ? [{ field: "placeId", code: "invalid" }] : []),
    ...(meals === null ? [{ field: "meals", code: "invalid" }] : []),
    ...(days && days.length !== periods.length ? [{ field: "days", code: "count" }] : []),
    ...(days?.some((day) => day.placeId === undefined || day.meals === null)
      ? [{ field: "days", code: "invalid" }]
      : []),
  ];
  if (refused.length > 0) throw invalidInput(refused);
  return {
    description,
    leaveAt: input.leaveAt,
    returnAt: input.returnAt,
    placeId: placeId!,
    meals: meals!,
    periods: periods.map((period, index) => ({
      period,
      placeId: days ? days[index]!.placeId! : placeId!,
      meals: days ? days[index]!.meals! : meals!,
    })),
  };
}

function dateRefusals({ leaveAt, returnAt }: PerDiemInput) {
  return [
    ...spendDateRefusals(leaveAt.slice(0, 10)).map(({ code }) => ({ field: "leaveAt", code })),
    ...spendDateRefusals(returnAt.slice(0, 10)).map(({ code }) => ({ field: "returnAt", code })),
  ];
}

function isLocalMinute(value: string): boolean {
  // Date rolls 30 February over to 2 March, so the parsed text has to match.
  const parsed = new Date(`${value}Z`).toJSON();
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) && !!parsed?.startsWith(value);
}

/** Undefined when the id is not a uuid. */
function parsePlace(value: string | null): string | null | undefined {
  if (value === null) return null;
  return parseUuid(value) ?? undefined;
}

function parseMeals(values: readonly string[]): PerDiemMeal[] | null {
  const known = values.every((value) => (PER_DIEM_MEALS as readonly string[]).includes(value));
  if (!known || new Set(values).size !== values.length) return null;
  return PER_DIEM_MEALS.filter((meal) => values.includes(meal));
}

function sum(values: readonly bigint[]): bigint {
  return values.reduce((total, value) => total + value, 0n);
}
