import type { Orm, Tx } from "@getbroccoli/sdk/db";

import {
  type ExpenseFields,
  expenseRepository,
  mileageRepository,
  type StoredExpense,
  type StoredLine,
  type StoredMileage,
} from "../db";
import {
  isPastFullRate,
  isPayable,
  type MileageQuote,
  ratesInForce,
  taxYearStart,
  tenthsOf,
  yearTenths,
} from "../domain";
import { refusedClaim } from "./claimReady";
import { expenseNames } from "./expenseNames";
import { fieldsOf, type Journey, loadRatesAndMiles, type PricedFrom, quoteFrom } from "./mileage";

/**
 * Reprices mileage expenses in the order given, before they are marked claimed. Earlier car miles
 * in this claim and the same tax year count, because they are not submitted yet. The caller holds
 * the row locks.
 */
export async function repriceForClaim(
  tx: Tx,
  ordered: readonly StoredExpense[],
): Promise<StoredExpense[]> {
  const updated = await repriceEach(tx, ordered, true);
  return ordered.map((expense) => updated.get(expense.id) ?? expense);
}

/**
 * Reprices not-claimed mileage among these rows and returns the ones whose total changed.
 * Locks in id order. A row that was claimed while this waited is left as it was.
 */
export async function refreshOpenMileage(
  tx: Tx,
  rows: readonly StoredExpense[],
): Promise<ReadonlyMap<string, StoredExpense>> {
  const openIds = rows
    .filter((row) => row.kind === "mileage" && row.status === "not_claimed")
    .map((row) => row.id);
  if (openIds.length === 0) return new Map();
  const locked = await expenseRepository(tx).lockByIds(openIds);
  const still = locked.filter((row) => row.kind === "mileage" && row.status === "not_claimed");
  return repriceEach(tx, still, false);
}

/** Reprices every not-claimed mileage expense of this employee. */
export async function refreshEmployeeMileage(tx: Tx, employeeId: string): Promise<void> {
  const open = await expenseRepository(tx).findOpenMileage(employeeId);
  await refreshOpenMileage(tx, open);
}

/** What a journey would pay. `pastFullRate`: it changed by its miles passing 10,000, not by a new rate. */
export interface JourneyPay {
  minor: bigint;
  pastFullRate: boolean;
  /** False when submitting refuses it with `unpaidJourney`. */
  payable: boolean;
}

/** Why a claim with this journey, which pays nothing, is refused. */
export function unpaidJourney(name: string): string {
  return `${name} pays nothing at the current mileage rates, so it can’t be claimed.`;
}

/** What each journey would pay in one claim of these expenses, priced as submitting prices them. */
export async function mileageTotalsForClaim(
  db: Orm | Tx,
  ordered: readonly StoredExpense[],
): Promise<ReadonlyMap<string, JourneyPay>> {
  const priced = await priceEach(db, ordered, true);
  return new Map(
    priced.map(({ expense, change }) => [
      expense.id,
      {
        minor: change?.fields.totalMinor ?? expense.totalMinor ?? 0n,
        pastFullRate: change?.pastFullRate ?? false,
        payable: change?.payable ?? true,
      },
    ]),
  );
}

async function repriceEach(
  tx: Tx,
  ordered: readonly StoredExpense[],
  running: boolean,
): Promise<Map<string, StoredExpense>> {
  const updated = new Map<string, StoredExpense>();
  for (const { expense, change } of await priceEach(tx, ordered, running)) {
    if (change && !change.payable && running) {
      const names = await expenseNames(tx, [expense]);
      throw refusedClaim(unpaidJourney(names.get(expense.id)!));
    }
    // An expense of nothing cannot be stored, so an open one keeps the lines already there.
    updated.set(
      expense.id,
      change?.payable ? await expenseRepository(tx).replace(expense.id, change.fields) : expense,
    );
  }
  return updated;
}

interface PricedJourney {
  expense: StoredExpense;
  /** Null when the lines already there stay. */
  change: PriceChange | null;
}

interface PriceChange {
  /** What to store. */
  fields: ExpenseFields;
  payable: boolean;
  pastFullRate: boolean;
}

/**
 * `running` adds each car journey's miles onto the next one in the same tax year. Refresh passes
 * false: drafts do not count against each other.
 */
async function priceEach(
  db: Orm | Tx,
  ordered: readonly StoredExpense[],
  running: boolean,
): Promise<PricedJourney[]> {
  const mileage = ordered.filter((expense) => expense.kind === "mileage");
  if (mileage.length === 0) return [];
  const employeeIds = [...new Set(mileage.map((expense) => expense.employeeId))];
  const loaded = await loadRatesAndMiles(db, employeeIds, null);
  const ids = mileage.map((expense) => expense.id);
  const journeys = new Map(
    (await mileageRepository(db).findByExpenseIds(ids)).map((row) => [row.expenseId, row]),
  );
  const lines = Map.groupBy(await expenseRepository(db).linesOf(ids), (line) => line.expenseId);
  const extra = new Map<string, number>();
  const priced: PricedJourney[] = [];
  for (const expense of mileage) {
    const { spendDate } = expense;
    const row = journeys.get(expense.id);
    if (!row || spendDate === null) continue;
    const journey = journeyOf({ ...expense, spendDate }, row);
    const key = `${expense.employeeId}|${taxYearStart(spendDate)}`;
    const extraTenths = running ? (extra.get(key) ?? 0) : 0;
    priced.push({
      expense,
      change: priceOne(expense, journey, lines.get(expense.id) ?? [], loaded, extraTenths),
    });
    extra.set(key, extraTenths + yearTenths(journey));
  }
  return priced;
}

function priceOne(
  expense: StoredExpense,
  journey: Journey,
  lines: readonly StoredLine[],
  loaded: PricedFrom,
  extraTenths: number,
): PriceChange | null {
  const quote = quoteFrom(loaded, expense.employeeId, journey, expense.totalCurrency, extraTenths);
  if (!quote) return null;
  if (expense.totalMinor === quote.totalMinor && linesMatch(lines, quote)) return null;
  const ratesNow = new Set<number | null>(
    ratesInForce(loaded.rates, journey.spendDate).flatMap((rate) => [
      rate.companyFirst,
      rate.companyAbove,
    ]),
  );
  return {
    fields: fieldsOf(journey, quote, expense.totalCurrency, expense.description),
    payable: isPayable(quote),
    pastFullRate:
      isPastFullRate(journey.vehicle, quote) &&
      lines.every(({ ratePence }) => ratesNow.has(ratePence)),
  };
}

function journeyOf(expense: StoredExpense & { spendDate: string }, row: StoredMileage): Journey {
  return {
    spendDate: expense.spendDate,
    origin: row.origin,
    destination: row.destination,
    returnJourney: row.returnJourney,
    milesTenths: tenthsOf(row.miles),
    vehicle: row.vehicle,
    passengers: row.passengers,
    purpose: row.purpose,
  };
}

function linesMatch(stored: readonly StoredLine[], quote: MileageQuote): boolean {
  if (stored.length !== quote.lines.length) return false;
  return quote.lines.every((line, index) => {
    const current = stored[index]!;
    return (
      current.position === index + 1 &&
      current.miles !== null &&
      tenthsOf(current.miles) === line.milesTenths &&
      current.ratePence === line.ratePence &&
      current.amountMinor === line.amountMinor &&
      current.taxableMinor === line.taxableMinor
    );
  });
}
