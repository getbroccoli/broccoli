import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { Money } from "@getbroccoli/sdk/money";

import {
  expenseRepository,
  mileageRepository,
  perDiemRepository,
  receiptScanRepository,
  type ScanStatus,
  type StoredHighlights,
  type StoredExpense,
  type StoredLine,
  type StoredMileage,
  type StoredPerDiem,
  type StoredWaitingLine,
} from "../db";
import type { ReceiptHighlight } from "@getbroccoli/sdk/files";

import {
  type MileageVehicle,
  milesText,
  paysTotal,
  type PerDiemMeal,
  RECEIPT_MARKS,
  type ReceiptMark,
  sum,
  tenPlaces,
  tenthsOf,
  type VatRate,
} from "../domain";

/** An expense line as screens show it. A receipt line may have no category yet. A mileage line has miles instead. */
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
  /** The amount as typed, when the expense was paid in another currency. */
  original: Money | null;
  /** Per diem lines only: the meals provided and the place priced, null in the UK. */
  meals: PerDiemMeal[] | null;
  perDiemPlaceId: string | null;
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

/** The trip stored for a per diem expense. Times are local "YYYY-MM-DDTHH:mm". */
export interface PerDiemTripView {
  leaveAt: string;
  returnAt: string;
  /** Null for a trip in the UK. */
  placeId: string | null;
  meals: PerDiemMeal[];
}

/** Where one field was read on one receipt, as fractions of its page. */
export type ReceiptHighlightView = ReceiptHighlight & { attachmentId: string };

/** The foreign amount an expense was paid in. Null when it was paid in the company currency. */
export interface ForeignView {
  currency: string;
  total: Money;
  rate: string;
  source: "ecb_daily" | "entered_rate" | "card_statement";
  rateDate: string;
  flag: "differs_from_reference" | null;
}

/** One line of a foreign receipt that waits for an exchange rate. */
export interface UnconvertedLineView {
  id: string;
  position: number;
  categoryId: string | null;
  description: string | null;
  /** The amount on the receipt, in its currency. */
  original: Money;
  vatRate: VatRate;
}

/** What a foreign receipt holds while it waits for an exchange rate. */
export interface UnconvertedView {
  currency: string;
  total: Money;
  lines: UnconvertedLineView[];
}

/** An expense with its lines, the VAT they hold, and its journey when it is mileage. */
export interface ExpenseView extends Omit<
  StoredExpense,
  | "totalMinor"
  | "totalCurrency"
  | "foreignCurrency"
  | "foreignTotalMinor"
  | "foreignRate"
  | "foreignSource"
  | "foreignRateDate"
  | "foreignFlag"
  | "receiptTotalMinor"
  | "receiptTotalCurrency"
  | "filledFromReceipt"
> {
  /** The currency it is kept in, set when it was created. */
  currency: string;
  total: Money | null;
  /** What its claim pays when a category limit cut it. Null when it pays the total. */
  pays: Money | null;
  vat: Money | null;
  /** The total printed on the receipt, when a reading stored one. */
  receiptTotal: Money | null;
  /** True while a receipt reading is queued and not applied yet. */
  readingReceipt: boolean;
  /** True when the last receipt reading ended and the expense still has none of its details. */
  receiptReadFoundNothing: boolean;
  foreign: ForeignView | null;
  /** Set only while a foreign receipt has no exchange rate. Its total is then null and `lines` empty. */
  unconverted: UnconvertedView | null;
  lines: LineView[];
  mileage: MileageJourneyView | null;
  perDiem: PerDiemTripView | null;
  filledFromReceipt: ReceiptMark[];
  receiptHighlights: ReceiptHighlightView[];
}

/** The expenses as views, each with its lines and, for mileage, its journey. */
export async function expenseViews(
  db: Orm | Tx,
  rows: readonly StoredExpense[],
): Promise<ExpenseView[]> {
  const ids = rows.map(({ id }) => id);
  const lines = Map.groupBy(await expenseRepository(db).linesOf(ids), ({ expenseId }) => expenseId);
  const withoutTotal = rows.filter(({ totalMinor }) => totalMinor === null).map(({ id }) => id);
  const waiting = Map.groupBy(
    await expenseRepository(db).waitingLinesOf(withoutTotal),
    ({ expenseId }) => expenseId,
  );
  const journeys = new Map(
    (await mileageRepository(db).findByExpenseIds(ids)).map((row) => [row.expenseId, row]),
  );
  const trips = new Map(
    (await perDiemRepository(db).findByExpenseIds(ids)).map((row) => [row.expenseId, row]),
  );
  const scans = receiptScanRepository(db);
  const statuses = await scans.statusesOf(ids);
  const highlights = new Map((await scans.highlightsOf(ids)).map((row) => [row.expenseId, row]));
  return rows.map((row) =>
    expenseView(row, lines.get(row.id) ?? [], {
      waiting: waiting.get(row.id) ?? [],
      journey: journeys.get(row.id) ?? null,
      trip: trips.get(row.id) ?? null,
      highlights: highlights.get(row.id) ?? null,
      scanStatus: statuses.get(row.id) ?? null,
    }),
  );
}

/** What an expense view adds from the rows around the expense. */
export interface ExpenseExtras {
  waiting: readonly StoredWaitingLine[];
  journey: StoredMileage | null;
  trip: StoredPerDiem | null;
  highlights: StoredHighlights | null;
  scanStatus: ScanStatus | null;
}

/** The expense with these of its lines, in their stored order. */
export function expenseView(
  expense: StoredExpense,
  lines: readonly StoredLine[],
  { waiting, journey, trip, highlights, scanStatus }: ExpenseExtras,
): ExpenseView {
  const {
    totalMinor,
    totalCurrency: currency,
    foreignCurrency,
    foreignTotalMinor,
    foreignRate,
    foreignSource,
    foreignRateDate,
    foreignFlag,
    receiptTotalMinor,
    receiptTotalCurrency,
    filledFromReceipt,
    ...fields
  } = expense;
  return {
    ...fields,
    currency,
    total: totalMinor === null ? null : { minor: totalMinor, currency },
    pays: paysOf(lines, currency),
    vat: vatOf(lines, currency),
    receiptTotal: moneyOrNull(receiptTotalMinor, receiptTotalCurrency),
    readingReceipt: scanStatus === "pending",
    receiptReadFoundNothing:
      scanStatus !== null &&
      scanStatus !== "pending" &&
      hasNoReceiptDetails(expense, [...lines, ...waiting]),
    filledFromReceipt: storedMarks(filledFromReceipt),
    foreign: foreignView({
      foreignCurrency,
      foreignTotalMinor,
      foreignRate,
      foreignSource,
      foreignRateDate,
      foreignFlag,
    }),
    unconverted: unconvertedView(waiting),
    lines: lineViews(lines, currency),
    mileage: journey ? journeyView(journey) : null,
    perDiem: trip ? tripView(trip) : null,
    receiptHighlights: highlightViews(highlights),
  };
}

/** A typed description can stay while a replacement receipt fills the rest. */
export function hasNoReceiptDetails(
  { merchant, filledFromReceipt, spendDate, totalMinor }: StoredExpense,
  lines: readonly (StoredLine | StoredWaitingLine)[],
): boolean {
  return (
    merchant === null &&
    !filledFromReceipt.includes("description") &&
    spendDate === null &&
    totalMinor === null &&
    lines.length === 0
  );
}

function tripView({ leaveAt, returnAt, placeId, meals }: StoredPerDiem): PerDiemTripView {
  return { leaveAt, returnAt, placeId, meals };
}

function highlightViews(stored: StoredHighlights | null): ReceiptHighlightView[] {
  if (!stored) return [];
  return stored.highlights.map((highlight) => ({
    ...highlight,
    attachmentId: stored.attachmentId,
  }));
}

function paysOf(lines: readonly StoredLine[], currency: string): Money | null {
  if (lines.every(({ paysMinor }) => paysMinor === null)) return null;
  return { minor: paysTotal(lines), currency };
}

function vatOf(lines: readonly StoredLine[], currency: string): Money | null {
  if (lines.length === 0) return null;
  return { minor: sum(lines.map(({ vatMinor }) => vatMinor)), currency };
}

function moneyOrNull(minor: bigint | null, currency: string | null): Money | null {
  if (minor === null || currency === null) return null;
  return { minor, currency };
}

function storedMarks(marks: readonly string[]): ReceiptMark[] {
  return marks.filter((mark): mark is ReceiptMark =>
    (RECEIPT_MARKS as readonly string[]).includes(mark),
  );
}

function lineViews(lines: readonly StoredLine[], currency: string): LineView[] {
  const money = (minor: bigint): Money => ({ minor, currency });
  return lines.map(
    ({ amountMinor, vatMinor, taxableMinor, originalMinor, originalCurrency, meals, ...line }) => ({
      ...line,
      meals: meals as PerDiemMeal[] | null,
      amount: money(amountMinor),
      vat: money(vatMinor),
      taxable: money(taxableMinor),
      original: moneyOrNull(originalMinor, originalCurrency),
    }),
  );
}

function unconvertedView(lines: readonly StoredWaitingLine[]): UnconvertedView | null {
  const currency = lines[0]?.originalCurrency;
  if (currency === undefined) return null;
  return {
    currency,
    total: { minor: sum(lines.map(({ originalMinor }) => originalMinor)), currency },
    lines: lines.map(({ id, position, categoryId, description, originalMinor, vatRate }) => ({
      id,
      position,
      categoryId,
      description,
      original: { minor: originalMinor, currency },
      vatRate,
    })),
  };
}

function foreignView(expense: {
  foreignCurrency: string | null;
  foreignTotalMinor: bigint | null;
  foreignRate: string | null;
  foreignSource: ForeignView["source"] | null;
  foreignRateDate: string | null;
  foreignFlag: ForeignView["flag"];
}): ForeignView | null {
  if (
    expense.foreignCurrency === null ||
    expense.foreignTotalMinor === null ||
    expense.foreignRate === null ||
    expense.foreignSource === null ||
    expense.foreignRateDate === null
  ) {
    return null;
  }
  return {
    currency: expense.foreignCurrency,
    total: { minor: expense.foreignTotalMinor, currency: expense.foreignCurrency },
    rate: tenPlaces(expense.foreignRate),
    source: expense.foreignSource,
    rateDate: expense.foreignRateDate,
    flag: expense.foreignFlag,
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
