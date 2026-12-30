import { invalidInput } from "@getbroccoli/sdk";
import { CURRENCY_MINOR_UNITS, multiplyMoney } from "@getbroccoli/sdk/money";

import { sum } from "./sum";

/** A journey's vehicle. Passengers are priced on their own, not as a vehicle. */
export const MILEAGE_VEHICLES = ["car_or_van", "motorcycle", "bicycle"] as const;

export type MileageVehicle = (typeof MILEAGE_VEHICLES)[number];

/** Which part of the 10,000-mile year a line pays. */
export const MILEAGE_BANDS = ["first", "above", "passenger"] as const;

export type MileageBand = (typeof MILEAGE_BANDS)[number];

/** 10,000 miles, in tenths. */
const TENTHS_AT_LIMIT = 100_000;

/** The most miles one journey stores: 99999.9. */
const MAX_TENTHS = 999_999;

/** HMRC and company pence per mile for one vehicle's two bands. */
export interface MileageBandRates {
  hmrcFirstPence: number;
  hmrcAbovePence: number;
  companyFirstPence: number;
  companyAbovePence: number;
}

/** What the pricer needs. The caller has already counted the tax year's car miles. */
export interface MileageQuoteInput {
  vehicle: MileageVehicle;
  /** The journey, in tenths of a mile: 151.0 miles is 1510. */
  milesTenths: number;
  passengers: number;
  /** Car or van tenths already counted in this tax year, excluding this journey. */
  countedTenths: number;
  currency: string;
  rates: MileageBandRates;
  passengerPence: { hmrc: number; company: number };
}

/** One priced band. `milesTenths` on a passenger line is journey miles times passengers. */
export interface QuotedMileageLine {
  band: MileageBand;
  milesTenths: number;
  ratePence: number;
  amountMinor: bigint;
  taxableMinor: bigint;
}

/** A rate that applies from a day on, until a later one for the same vehicle. */
export interface DatedRate {
  vehicle: string;
  effectiveFrom: string;
}

/** Miles as stored, such as "9880.0", on their spend date. */
export interface DatedMiles {
  spendDate: string;
  miles: string;
}

/** The lines a journey stores, and where it sits against the year's 10,000 miles. */
export interface MileageQuote {
  lines: QuotedMileageLine[];
  totalMinor: bigint;
  taxableMinor: bigint;
  milesBeforeTenths: number;
  milesAfterTenths: number;
}

/**
 * Prices one journey. Cars and vans split at 10,000 miles; a motorcycle or bicycle is one line
 * and does not move that counter. A currency that is not priced in hundredths is refused: the
 * screen's pence are hundredths.
 */
export function quoteMileage(input: MileageQuoteInput): MileageQuote {
  if (CURRENCY_MINOR_UNITS[input.currency] !== 2) {
    throw invalidInput([{ field: "currency", code: "scale" }]);
  }
  const car = input.vehicle === "car_or_van";
  const bands = car ? carBands(input) : [firstBand(input.milesTenths, input.rates)];
  if (car && input.passengers > 0) {
    bands.push({
      band: "passenger",
      tenths: input.milesTenths * input.passengers,
      company: input.passengerPence.company,
      hmrc: input.passengerPence.hmrc,
    });
  }
  // A company may pay nothing for one band, such as passengers. The others still pay.
  const lines = bands
    .filter((band) => band.tenths > 0)
    .map((band) => lineOf(band, input.currency))
    .filter((line) => line.amountMinor > 0n);
  return {
    lines,
    totalMinor: sum(lines.map((line) => line.amountMinor)),
    taxableMinor: sum(lines.map((line) => line.taxableMinor)),
    milesBeforeTenths: input.countedTenths,
    milesAfterTenths: input.countedTenths + yearTenths(input),
  };
}

/** The tenths a journey adds to the year's 10,000 miles: only a car or van's count. */
export function yearTenths({
  vehicle,
  milesTenths,
}: Pick<MileageQuoteInput, "vehicle" | "milesTenths">): number {
  return vehicle === "car_or_van" ? milesTenths : 0;
}

/** Whether this journey takes the year's car miles past the ones paid at the full rate. */
export function isPastFullRate(vehicle: MileageVehicle, quote: MileageQuote): boolean {
  return vehicle === "car_or_van" && quote.milesAfterTenths > TENTHS_AT_LIMIT;
}

/** A journey no line pays for is not an expense. */
export function isPayable({ lines }: MileageQuote): boolean {
  return lines.length > 0;
}

/** Each vehicle's rate on this day: the latest one already in effect. */
export function ratesInForce<T extends DatedRate>(rows: readonly T[], day: string): T[] {
  const best = new Map<string, T>();
  for (const row of rows) {
    if (row.effectiveFrom > day) continue;
    const current = best.get(row.vehicle);
    if (!current || row.effectiveFrom > current.effectiveFrom) best.set(row.vehicle, row);
  }
  return [...best.values()];
}

export function rateInForce<T extends DatedRate>(
  rows: readonly T[],
  vehicle: string,
  day: string,
): T | null {
  return ratesInForce(rows, day).find((row) => row.vehicle === vehicle) ?? null;
}

/** The claimed car miles of this spend date's tax year, in tenths. */
export function countedTenths(rows: readonly DatedMiles[] | undefined, spendDate: string): number {
  const start = taxYearStart(spendDate);
  const end = taxYearEnd(start);
  return (rows ?? []).reduce(
    (total, row) =>
      row.spendDate >= start && row.spendDate <= end ? total + tenthsOf(row.miles) : total,
    0,
  );
}

/** The 6 April that opens the UK tax year of this spend date. */
export function taxYearStart(spendDate: string): string {
  const year = Number(spendDate.slice(0, 4));
  const startsThisYear = spendDate.slice(5) >= "04-06";
  return `${startsThisYear ? year : year - 1}-04-06`;
}

/** The 5 April that closes the tax year opening on `start`. */
function taxYearEnd(start: string): string {
  return `${Number(start.slice(0, 4)) + 1}-04-05`;
}

/**
 * Miles as typed, in tenths. Null when it is not a positive number of at most one decimal,
 * or above 99999.9.
 */
export function parseMilesTenths(text: string): number | null {
  const match = /^(\d{1,5})(?:\.(\d))?$/.exec(text.trim());
  if (!match) return null;
  const tenths = Number(match[1]) * 10 + Number(match[2] ?? "0");
  return tenths > 0 && tenths <= MAX_TENTHS ? tenths : null;
}

/** Tenths as miles with one decimal, such as 1510 → "151.0". */
export function milesText(tenths: number): string {
  const whole = Math.trunc(tenths / 10);
  const fraction = Math.abs(tenths % 10);
  return `${whole}.${fraction}`;
}

const METRES_PER_MILE = 1609.344;

/** Metres as miles with one decimal, such as 68076 → "42.3". */
export function milesFromMetres(metres: number): string {
  return milesText(Math.round((metres / METRES_PER_MILE) * 10));
}

/** A numeric miles value as tenths. "9880.0" is 98800. */
export function tenthsOf(value: string): number {
  const [whole = "0", fraction = ""] = value.split(".");
  const sign = whole.startsWith("-") ? -1 : 1;
  return sign * (Number(whole.replace("-", "")) * 10 + Number(fraction[0] ?? "0"));
}

interface Band {
  band: MileageBand;
  tenths: number;
  company: number;
  hmrc: number;
}

function carBands(input: MileageQuoteInput): Band[] {
  const room = Math.max(0, TENTHS_AT_LIMIT - input.countedTenths);
  const first = Math.min(input.milesTenths, room);
  return [
    firstBand(first, input.rates),
    {
      band: "above",
      tenths: input.milesTenths - first,
      company: input.rates.companyAbovePence,
      hmrc: input.rates.hmrcAbovePence,
    },
  ];
}

function firstBand(tenths: number, rates: MileageBandRates): Band {
  return {
    band: "first",
    tenths,
    company: rates.companyFirstPence,
    hmrc: rates.hmrcFirstPence,
  };
}

/** Pence for these tenths at this rate: tenths × pence ÷ 10, half away from zero. */
function lineOf(band: Band, currency: string): QuotedMileageLine {
  const gap = band.company - band.hmrc;
  return {
    band: band.band,
    milesTenths: band.tenths,
    ratePence: band.company,
    amountMinor: penceOf(band.tenths, band.company, currency),
    taxableMinor: gap > 0 ? penceOf(band.tenths, gap, currency) : 0n,
  };
}

function penceOf(tenths: number, ratePence: number, currency: string): bigint {
  return multiplyMoney({ minor: BigInt(tenths), currency }, pencePerMile(ratePence)).minor;
}

/** Whole pence per mile as a rate of tenths, so 55p is "5.5". */
function pencePerMile(pence: number): string {
  const negative = pence < 0;
  const absolute = Math.abs(pence);
  const whole = Math.trunc(absolute / 10);
  const fraction = absolute % 10;
  const text = fraction === 0 ? `${whole}` : `${whole}.${fraction}`;
  return negative ? `-${text}` : text;
}
