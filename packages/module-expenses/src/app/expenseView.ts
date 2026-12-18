import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { Money } from "@getbroccoli/sdk/money";

import {
  expenseRepository,
  mileageRepository,
  type StoredExpense,
  type StoredLine,
  type StoredMileage,
  tenthsOf,
} from "../db";
import type { MileageVehicle, VatRate } from "../domain";
import { milesText } from "../domain";

/** An expense line as screens show it. A mileage line has miles instead of a category. */
export interface LineView {
  id: string;
  expenseId: string;
  position: number;
  categoryId: string | null;
  description: string | null;
  amount: Money;
  vatRate: VatRate;
  vat: Money;
  miles: string | null;
  ratePence: number | null;
  taxable: Money;
}

/** The journey stored for a mileage expense. Miles are one decimal, such as "151.0". */
export interface MileageJourneyView {
  origin: string;
  destination: string;
  returnJourney: boolean;
  miles: string;
  vehicle: MileageVehicle;
  passengers: number;
  purpose: string | null;
}

/** An expense with its lines, the VAT they hold, and its journey when it is mileage. */
export interface ExpenseView extends Omit<StoredExpense, "totalMinor" | "totalCurrency"> {
  total: Money;
  vat: Money;
  lines: LineView[];
  mileage: MileageJourneyView | null;
}

/** The expenses as views, each with its lines and, for mileage, its journey. */
export async function expenseViews(
  db: Orm | Tx,
  rows: readonly StoredExpense[],
): Promise<ExpenseView[]> {
  const ids = rows.map(({ id }) => id);
  const lines = Map.groupBy(
    await expenseRepository(db).linesOf(ids),
    ({ expenseId }) => expenseId,
  );
  const journeys = new Map(
    (await mileageRepository(db).findByExpenseIds(ids)).map((row) => [row.expenseId, row]),
  );
  return rows.map((row) => expenseView(row, lines.get(row.id) ?? [], journeys.get(row.id) ?? null));
}

/** The expense with these of its lines, in their stored order. */
export function expenseView(
  expense: StoredExpense,
  lines: readonly StoredLine[],
  journey: StoredMileage | null,
): ExpenseView {
  const { totalMinor, totalCurrency: currency, ...fields } = expense;
  const money = (minor: bigint): Money => ({ minor, currency });
  return {
    ...fields,
    total: money(totalMinor),
    vat: money(lines.reduce((sum, { vatMinor }) => sum + vatMinor, 0n)),
    lines: lines.map(({ amountMinor, vatMinor, taxableMinor, ...line }) => ({
      ...line,
      amount: money(amountMinor),
      vat: money(vatMinor),
      taxable: money(taxableMinor),
    })),
    mileage: journey ? journeyView(journey) : null,
  };
}

function journeyView(row: StoredMileage): MileageJourneyView {
  return {
    origin: row.origin,
    destination: row.destination,
    returnJourney: row.returnJourney,
    miles: milesText(tenthsOf(row.miles)),
    vehicle: row.vehicle,
    passengers: row.passengers,
    purpose: row.purpose,
  };
}
