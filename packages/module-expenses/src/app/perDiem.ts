import { invalidInput, parseUuid } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { ExchangeRates } from "@getbroccoli/sdk/exchangeRates";
import { CURRENCY_MINOR_UNITS, type Money } from "@getbroccoli/sdk/money";

import {
  type ExpenseFields,
  perDiemRepository,
  settingsRepository,
  type StoredPerDiemRate,
  type StoredPerDiemSettings,
} from "../db";
import {
  abroadPeriodMinor,
  convertMinor,
  HMRC_UK_PER_DIEM,
  MAX_PER_DIEM_DAYS,
  PER_DIEM_MEALS,
  type PerDiemMeal,
  type PerDiemPeriod,
  perDiemPeriods,
  ukPeriodMinor,
} from "../domain";
import { MAX_TEXT_LENGTH, spendDateRefusals } from "./expenseInput";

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
}

export interface PerDiemQuoteView {
  lines: PerDiemQuoteLineView[];
  total: Money;
}

interface PricedPeriod {
  period: PerDiemPeriod;
  placeId: string | null;
  meals: PerDiemMeal[];
  amountMinor: bigint;
  taxableMinor: bigint;
  original: Money | null;
}

interface Trip {
  description: string | null;
  leaveAt: string;
  returnAt: string;
  placeId: string | null;
  meals: PerDiemMeal[];
  periods: { period: PerDiemPeriod; placeId: string | null; meals: PerDiemMeal[] }[];
}

/** Prices a trip as a save would store it. */
export async function perDiemFields(
  db: Tx,
  exchangeRates: ExchangeRates,
  input: PerDiemInput,
  currency: string,
): Promise<ExpenseFields> {
  const trip = parseTrip(input);
  const priced = await pricePeriods(db, exchangeRates, trip, currency);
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
  const priced = await pricePeriods(db, exchangeRates, parseTrip(input), currency);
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
    })),
    total: money(sum(priced.map(({ amountMinor }) => amountMinor))),
  };
}

async function pricePeriods(
  db: Tx,
  exchangeRates: ExchangeRates,
  trip: Trip,
  currency: string,
): Promise<PricedPeriod[]> {
  const settings = await settingsRepository(db).readPerDiem();
  const places = await placesOf(db, trip);
  const rateOn = await ratesOnLeaveDay(db, exchangeRates, trip, places, currency);
  const priced = trip.periods.map(({ period, placeId, meals }) => {
    const place = placeId ? places.get(placeId)! : null;
    const own = place
      ? abroadMinor(period, meals, place, settings)
      : ukMinor(period, meals, settings);
    const placeCurrency = place?.currency ?? "GBP";
    const convert = (minor: bigint) => rateOn(placeCurrency, minor);
    const amountMinor = convert(own.company);
    const hmrcMinor = convert(own.hmrc);
    return {
      period,
      placeId,
      meals,
      amountMinor,
      taxableMinor: amountMinor > hmrcMinor ? amountMinor - hmrcMinor : 0n,
      original: placeCurrency === currency ? null : { minor: own.company, currency: placeCurrency },
    };
  });
  // A period under 5 hours pays nothing, but a trip that pays nothing is not an expense.
  if (priced.every(({ amountMinor }) => amountMinor === 0n)) {
    throw invalidInput([{ field: "returnAt", code: "amount" }]);
  }
  return priced;
}

function ukMinor(period: PerDiemPeriod, meals: PerDiemMeal[], settings: StoredPerDiemSettings) {
  return {
    company: ukPeriodMinor(period, meals, {
      fiveHourMinor: settings.ukFiveHourMinor,
      tenHourMinor: settings.ukTenHourMinor,
      fifteenHourMinor: settings.ukFifteenHourMinor,
      lateMinor: settings.ukLateMinor,
    }),
    hmrc: ukPeriodMinor(period, meals, HMRC_UK_PER_DIEM),
  };
}

function abroadMinor(
  period: PerDiemPeriod,
  meals: PerDiemMeal[],
  place: StoredPerDiemRate,
  settings: StoredPerDiemSettings,
) {
  const percents = {
    breakfast: settings.breakfastPercent,
    lunch: settings.lunchPercent,
    dinner: settings.dinnerPercent,
  };
  return {
    company: abroadPeriodMinor(
      period,
      meals,
      {
        over5hMinor: place.companyOver5hMinor,
        over10hMinor: place.companyOver10hMinor,
        fullDayMinor: place.companyFullDayMinor,
      },
      percents,
    ),
    hmrc: abroadPeriodMinor(
      period,
      meals,
      {
        over5hMinor: place.hmrcOver5hMinor,
        over10hMinor: place.hmrcOver10hMinor,
        fullDayMinor: place.hmrcFullDayMinor,
      },
      percents,
    ),
  };
}

async function placesOf(db: Tx, trip: Trip): Promise<Map<string, StoredPerDiemRate>> {
  const ids = [...new Set(trip.periods.flatMap(({ placeId }) => (placeId ? [placeId] : [])))];
  const found = new Map(
    (await perDiemRepository(db).findRates(ids)).map((place) => [place.id, place]),
  );
  if (found.size < ids.length) throw invalidInput([{ field: "placeId", code: "unknown" }]);
  return found;
}

/** Converts each currency the trip needs at the leave day's ECB rate. */
async function ratesOnLeaveDay(
  db: Tx,
  exchangeRates: ExchangeRates,
  trip: Trip,
  places: ReadonlyMap<string, StoredPerDiemRate>,
  currency: string,
): Promise<(from: string, minor: bigint) => bigint> {
  const needed = new Set(
    trip.periods.map(({ placeId }) => (placeId ? places.get(placeId)!.currency : "GBP")),
  );
  needed.delete(currency);
  const on = trip.leaveAt.slice(0, 10);
  const rates = new Map<string, string>();
  for (const from of needed) {
    const found = await exchangeRates.rateFor(db, { from, to: currency, on });
    if (!found) throw invalidInput([{ field: "leaveAt", code: "rate" }]);
    rates.set(from, found.rate);
  }
  return (from, minor) =>
    from === currency ? minor : convertMinor(minor, rates.get(from)!, scale(from), scale(currency));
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

function scale(currency: string): number {
  return CURRENCY_MINOR_UNITS[currency] ?? 2;
}
