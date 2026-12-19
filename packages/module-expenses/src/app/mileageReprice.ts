import type { Tx } from "@getbroccoli/sdk/db";

import {
  expenseRepository,
  mileageRepository,
  type StoredExpense,
  type StoredLine,
  type StoredMileage,
  tenthsOf,
} from "../db";
import { type MileageQuote, taxYearStart } from "../domain";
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

/**
 * `running` adds each car journey's miles onto the next one in the same tax year. Refresh passes
 * false: drafts do not count against each other.
 */
async function repriceEach(
  tx: Tx,
  ordered: readonly StoredExpense[],
  running: boolean,
): Promise<Map<string, StoredExpense>> {
  const mileage = ordered.filter((expense) => expense.kind === "mileage");
  const updated = new Map<string, StoredExpense>();
  if (mileage.length === 0) return updated;
  const employeeIds = [...new Set(mileage.map((expense) => expense.employeeId))];
  const loaded = await loadRatesAndMiles(tx, employeeIds, null);
  const ids = mileage.map((expense) => expense.id);
  const journeys = new Map(
    (await mileageRepository(tx).findByExpenseIds(ids)).map((row) => [row.expenseId, row]),
  );
  const lines = Map.groupBy(await expenseRepository(tx).linesOf(ids), (line) => line.expenseId);
  const extra = new Map<string, number>();
  for (const expense of ordered) {
    if (expense.kind !== "mileage" || expense.spendDate === null) continue;
    const key = `${expense.employeeId}|${taxYearStart(expense.spendDate)}`;
    const result = await repriceOne(
      tx,
      expense,
      journeys.get(expense.id),
      lines.get(expense.id) ?? [],
      loaded,
      running ? (extra.get(key) ?? 0) : 0,
    );
    if (!result) continue;
    updated.set(expense.id, result.expense);
    if (running) extra.set(key, (extra.get(key) ?? 0) + result.carTenths);
  }
  return updated;
}

async function repriceOne(
  tx: Tx,
  expense: StoredExpense,
  journey: StoredMileage | undefined,
  lines: readonly StoredLine[],
  loaded: PricedFrom,
  extraTenths: number,
): Promise<{ expense: StoredExpense; carTenths: number } | null> {
  const spendDate = expense.spendDate;
  if (!journey || spendDate === null) return null;
  const parsed = journeyOf({ ...expense, spendDate }, journey);
  const carTenths = parsed.vehicle === "car_or_van" ? parsed.milesTenths : 0;
  const quote = quoteFrom(loaded, expense.employeeId, parsed, expense.totalCurrency, extraTenths);
  // A rate of nothing cannot be stored. Leave the lines already there rather than fail the read.
  if (!quote || quote.totalMinor <= 0n || quote.lines.some((line) => line.amountMinor <= 0n)) {
    return { expense, carTenths };
  }
  if (expense.totalMinor === quote.totalMinor && linesMatch(lines, quote)) {
    return { expense, carTenths };
  }
  const stored = await expenseRepository(tx).replace(
    expense.id,
    fieldsOf(parsed, quote, expense.totalCurrency, expense.description),
  );
  return { expense: stored, carTenths };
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
