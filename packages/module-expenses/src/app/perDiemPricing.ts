import { invalidInput } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { ExchangeRates } from "@getbroccoli/sdk/exchangeRates";
import { CURRENCY_MINOR_UNITS, type Money } from "@getbroccoli/sdk/money";

import {
  perDiemRepository,
  settingsRepository,
  type StoredPerDiemRate,
  type StoredPerDiemSettings,
} from "../db";
import {
  abroadPeriodParts,
  convertMinor,
  HMRC_UK_PER_DIEM,
  partsMinor,
  type PerDiemMeal,
  type PerDiemPart,
  type PerDiemPeriod,
  ukPeriodParts,
} from "../domain";

/** A currency the trip was paid back from, at the leave day's rate into the company currency. */
export interface PerDiemConversion {
  currency: string;
  rate: string;
  rateDate: string;
}

export interface PricedPeriod {
  period: PerDiemPeriod;
  placeId: string | null;
  meals: PerDiemMeal[];
  amountMinor: bigint;
  taxableMinor: bigint;
  original: Money | null;
  parts: PerDiemPart[];
  placeCurrency: string;
}

export interface Priced {
  periods: PricedPeriod[];
  conversions: PerDiemConversion[];
}

export interface Trip {
  description: string | null;
  leaveAt: string;
  returnAt: string;
  placeId: string | null;
  meals: PerDiemMeal[];
  periods: { period: PerDiemPeriod; placeId: string | null; meals: PerDiemMeal[] }[];
}

/** Prices each period at the company's rates and HMRC's, converted into the company currency. */
export async function pricePeriods(
  db: Tx,
  exchangeRates: ExchangeRates,
  trip: Trip,
  currency: string,
): Promise<Priced> {
  const settings = await settingsRepository(db).readPerDiem();
  const places = await placesOf(db, trip);
  const { rateOn, conversions } = await ratesOnLeaveDay(db, exchangeRates, trip, places, currency);
  const priced = trip.periods.map(({ period, placeId, meals }) => {
    const place = placeId ? places.get(placeId)! : null;
    const own = place
      ? abroadMinor(period, meals, place, settings)
      : ukMinor(period, meals, settings);
    const placeCurrency = place?.currency ?? "GBP";
    const convert = (minor: bigint) => rateOn(placeCurrency, minor);
    const ownMinor = partsMinor(own.company);
    const amountMinor = convert(ownMinor);
    const hmrcMinor = convert(partsMinor(own.hmrc));
    return {
      period,
      placeId,
      meals,
      amountMinor,
      taxableMinor: amountMinor > hmrcMinor ? amountMinor - hmrcMinor : 0n,
      original: placeCurrency === currency ? null : { minor: ownMinor, currency: placeCurrency },
      parts: own.company,
      placeCurrency,
    };
  });
  // A period under 5 hours pays nothing, but a trip that pays nothing is not an expense.
  if (priced.every(({ amountMinor }) => amountMinor === 0n)) {
    throw invalidInput([{ field: "returnAt", code: "amount" }]);
  }
  return { periods: priced, conversions };
}

function ukMinor(period: PerDiemPeriod, meals: PerDiemMeal[], settings: StoredPerDiemSettings) {
  return {
    company: ukPeriodParts(period, meals, {
      fiveHourMinor: settings.ukFiveHourMinor,
      tenHourMinor: settings.ukTenHourMinor,
      fifteenHourMinor: settings.ukFifteenHourMinor,
      lateMinor: settings.ukLateMinor,
    }),
    hmrc: ukPeriodParts(period, meals, HMRC_UK_PER_DIEM),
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
    company: abroadPeriodParts(
      period,
      meals,
      {
        over5hMinor: place.companyOver5hMinor,
        over10hMinor: place.companyOver10hMinor,
        fullDayMinor: place.companyFullDayMinor,
      },
      percents,
    ),
    hmrc: abroadPeriodParts(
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
): Promise<{
  rateOn: (from: string, minor: bigint) => bigint;
  conversions: PerDiemConversion[];
}> {
  const needed = new Set(
    trip.periods.map(({ placeId }) => (placeId ? places.get(placeId)!.currency : "GBP")),
  );
  needed.delete(currency);
  const on = trip.leaveAt.slice(0, 10);
  const rates = new Map<string, string>();
  const conversions: PerDiemConversion[] = [];
  for (const from of needed) {
    const found = await exchangeRates.rateFor(db, { from, to: currency, on });
    if (!found) throw invalidInput([{ field: "leaveAt", code: "rate" }]);
    rates.set(from, found.rate);
    conversions.push({ currency: from, ...found });
  }
  return {
    rateOn: (from, minor) =>
      from === currency
        ? minor
        : convertMinor(minor, rates.get(from)!, scale(from), scale(currency)),
    conversions,
  };
}

function scale(currency: string): number {
  return CURRENCY_MINOR_UNITS[currency] ?? 2;
}
