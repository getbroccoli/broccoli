import { invalidInput } from "@getbroccoli/sdk";
import { type Orm, type Tx } from "@getbroccoli/sdk/db";
import type { Money } from "@getbroccoli/sdk/money";

import { type ExpenseFields, mileageRepository, type StoredMileageRate, tenthsOf } from "../db";
import {
  MILEAGE_VEHICLES,
  type MileageBand,
  type MileageQuote,
  type MileageVehicle,
  milesText,
  parseMilesTenths,
  quoteMileage,
  taxYearEnd,
  taxYearStart,
} from "../domain";
import { MAX_TEXT_LENGTH, spendDateRefusals } from "./expenseInput";

/** A mileage journey as its employee sends it. Miles are text, such as "151.0" or "9880". */
export interface MileageInput {
  spendDate: string;
  origin: string;
  destination: string;
  returnJourney: boolean;
  miles: string;
  vehicle: string;
  passengers: number;
  purpose: string | null;
}

/** A quote request. `expenseId` is left out of the miles already counted. */
export interface MileageQuoteRequest extends MileageInput {
  expenseId?: string | null;
}

/** One priced band, as a screen reads it. */
export interface MileageQuoteLineView {
  band: MileageBand;
  miles: string;
  ratePence: number;
  amount: Money;
  taxable: Money;
}

/** Where a journey sits against the tax year's 10,000 miles, with its priced bands. */
export interface MileageQuoteView {
  lines: MileageQuoteLineView[];
  total: Money;
  taxYearStart: string;
  milesBefore: string;
  milesAfter: string;
}

/** The priced fields of a new mileage expense. Refuses a journey that does not price above zero. */
export async function mileageFields(
  db: Orm | Tx,
  employeeId: string,
  input: MileageInput,
  currency: string,
  excludeId: string | null,
): Promise<ExpenseFields> {
  const journey = parseMileage(input);
  const quote = await quoted(db, employeeId, journey, currency, excludeId, 0);
  return fieldsOf(journey, payable(quote), currency, null);
}

/** The same price a save would store, without writing. */
export async function mileageQuoteFor(
  db: Orm | Tx,
  employeeId: string,
  input: MileageInput,
  currency: string,
  excludeId: string | null,
): Promise<MileageQuoteView> {
  const journey = parseMileage(input);
  const quote = payable(await quoted(db, employeeId, journey, currency, excludeId, 0));
  return viewOf(quote, currency, taxYearStart(journey.spendDate));
}

export interface Journey {
  spendDate: string;
  origin: string;
  destination: string;
  returnJourney: boolean;
  milesTenths: number;
  vehicle: MileageVehicle;
  passengers: number;
  purpose: string | null;
}

export interface PricedFrom {
  rates: readonly StoredMileageRate[];
  claimed: ReadonlyMap<string, ClaimedMiles[]>;
}

export async function loadRatesAndMiles(
  db: Orm | Tx,
  employeeIds: readonly string[],
  excludeId: string | null,
): Promise<PricedFrom> {
  const repository = mileageRepository(db);
  const rates = await repository.list();
  const claimed = await repository.claimedCarMiles(employeeIds, excludeId);
  return { rates, claimed: Map.groupBy(claimed, (row) => row.employeeId) };
}

export function quoteFrom(
  loaded: PricedFrom,
  employeeId: string,
  journey: Journey,
  currency: string,
  extraTenths: number,
): MileageQuote | null {
  const rates = inForceOne(loaded.rates, journey.vehicle, journey.spendDate);
  if (!rates) return null;
  const passenger = passengerPence(loaded.rates, journey);
  if (!passenger) return null;
  return quoteMileage({
    vehicle: journey.vehicle,
    milesTenths: journey.milesTenths,
    passengers: journey.passengers,
    countedTenths: countedTenths(loaded.claimed.get(employeeId), journey.spendDate) + extraTenths,
    currency,
    rates: {
      hmrcFirstPence: rates.hmrcFirst,
      hmrcAbovePence: rates.hmrcAbove,
      companyFirstPence: rates.companyFirst,
      companyAbovePence: rates.companyAbove,
    },
    passengerPence: passenger,
  });
}

export function fieldsOf(
  journey: Journey,
  quote: MileageQuote,
  currency: string,
  description: string | null,
): ExpenseFields {
  return {
    spendDate: journey.spendDate,
    merchant: null,
    description,
    totalMinor: quote.totalMinor,
    totalCurrency: currency,
    kind: "mileage",
    mileage: {
      origin: journey.origin,
      destination: journey.destination,
      returnJourney: journey.returnJourney,
      miles: milesText(journey.milesTenths),
      vehicle: journey.vehicle,
      passengers: journey.passengers,
      purpose: journey.purpose,
    },
    perDiem: null,
    lines: quote.lines.map((line, index) => ({
      position: index + 1,
      categoryId: null,
      description: null,
      amountMinor: line.amountMinor,
      vatRate: "no_vat" as const,
      vatMinor: 0n,
      miles: milesText(line.milesTenths),
      ratePence: line.ratePence,
      taxableMinor: line.taxableMinor,
      originalMinor: null,
      originalCurrency: null,
    })),
    foreignCurrency: null,
    foreignTotalMinor: null,
    foreignRate: null,
    foreignSource: null,
    foreignRateDate: null,
    foreignFlag: null,
  };
}

export function ratesInForce(rows: readonly StoredMileageRate[], day: string): StoredMileageRate[] {
  const best = new Map<string, StoredMileageRate>();
  for (const row of rows) {
    if (row.effectiveFrom > day) continue;
    const current = best.get(row.vehicle);
    if (!current || row.effectiveFrom > current.effectiveFrom) best.set(row.vehicle, row);
  }
  return [...best.values()];
}

function inForceOne(
  rows: readonly StoredMileageRate[],
  vehicle: string,
  day: string,
): StoredMileageRate | null {
  return ratesInForce(rows, day).find((row) => row.vehicle === vehicle) ?? null;
}

/** Most passengers one car or van journey carries. */
const MAX_PASSENGERS = 8;

/** The miles already claimed for one employee in the tax years a quote needs. */
interface ClaimedMiles {
  spendDate: string;
  miles: string;
}

function parseMileage(input: MileageInput): Journey {
  const origin = input.origin.trim();
  const destination = input.destination.trim();
  const purpose = input.purpose?.trim() || null;
  const milesTenths = parseMilesTenths(input.miles);
  const vehicle = knownVehicle(input.vehicle);
  const refused = [
    ...spendDateRefusals(input.spendDate),
    ...(origin === "" ? [{ field: "origin", code: "required" }] : []),
    ...(origin.length > MAX_TEXT_LENGTH ? [{ field: "origin", code: "too_long" }] : []),
    ...(destination === "" ? [{ field: "destination", code: "required" }] : []),
    ...(destination.length > MAX_TEXT_LENGTH ? [{ field: "destination", code: "too_long" }] : []),
    ...((purpose?.length ?? 0) > MAX_TEXT_LENGTH ? [{ field: "purpose", code: "too_long" }] : []),
    ...(milesTenths === null ? [{ field: "miles", code: "invalid" }] : []),
    ...(vehicle === null ? [{ field: "vehicle", code: "invalid" }] : []),
    ...passengerRefusals(vehicle, input.passengers),
    ...(input.returnJourney !== true && input.returnJourney !== false
      ? [{ field: "returnJourney", code: "invalid" }]
      : []),
  ];
  if (refused.length > 0) throw invalidInput(refused);
  return {
    spendDate: input.spendDate,
    origin,
    destination,
    returnJourney: input.returnJourney,
    milesTenths: milesTenths!,
    vehicle: vehicle!,
    passengers: input.passengers,
    purpose,
  };
}

function knownVehicle(value: string): MileageVehicle | null {
  return (MILEAGE_VEHICLES as readonly string[]).includes(value) ? (value as MileageVehicle) : null;
}

function passengerRefusals(vehicle: MileageVehicle | null, passengers: number) {
  if (!Number.isInteger(passengers) || passengers < 0 || passengers > MAX_PASSENGERS) {
    return [{ field: "passengers", code: "invalid" }];
  }
  if (vehicle !== null && vehicle !== "car_or_van" && passengers !== 0) {
    return [{ field: "passengers", code: "invalid" }];
  }
  return [];
}

async function quoted(
  db: Orm | Tx,
  employeeId: string,
  journey: Journey,
  currency: string,
  excludeId: string | null,
  extraTenths: number,
): Promise<MileageQuote | null> {
  const loaded = await loadRatesAndMiles(db, [employeeId], excludeId);
  return quoteFrom(loaded, employeeId, journey, currency, extraTenths);
}

function passengerPence(rates: readonly StoredMileageRate[], journey: Journey) {
  if (journey.vehicle !== "car_or_van" || journey.passengers === 0) {
    return { hmrc: 0, company: 0 };
  }
  const row = inForceOne(rates, "passenger", journey.spendDate);
  return row ? { hmrc: row.hmrcFirst, company: row.companyFirst } : null;
}

function countedTenths(rows: readonly ClaimedMiles[] | undefined, spendDate: string): number {
  const start = taxYearStart(spendDate);
  const end = taxYearEnd(start);
  return (rows ?? []).reduce(
    (sum, row) =>
      row.spendDate >= start && row.spendDate <= end ? sum + tenthsOf(row.miles) : sum,
    0,
  );
}

/** A quote that pays nothing cannot be stored: a line amount has to be above zero. */
function payable(quote: MileageQuote | null): MileageQuote {
  if (!quote) throw invalidInput([{ field: "spendDate", code: "rates" }]);
  if (quote.totalMinor <= 0n || quote.lines.some((line) => line.amountMinor <= 0n)) {
    throw invalidInput([{ field: "miles", code: "amount" }]);
  }
  return quote;
}

function viewOf(quote: MileageQuote, currency: string, start: string): MileageQuoteView {
  const money = (minor: bigint): Money => ({ minor, currency });
  return {
    lines: quote.lines.map((line) => ({
      band: line.band,
      miles: milesText(line.milesTenths),
      ratePence: line.ratePence,
      amount: money(line.amountMinor),
      taxable: money(line.taxableMinor),
    })),
    total: money(quote.totalMinor),
    taxYearStart: start,
    milesBefore: milesText(quote.milesBeforeTenths),
    milesAfter: milesText(quote.milesAfterTenths),
  };
}
