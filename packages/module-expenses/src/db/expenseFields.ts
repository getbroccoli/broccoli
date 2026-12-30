import type { PerDiemMeal, VatRate } from "../domain";
import type { ExpenseKind } from "./expensesTable";
import type { MileageWrite } from "./mileageRepository";
import type { PerDiemWrite } from "./perDiemRepository";

/** A line ready to store. A receipt line may have no category yet; a mileage line has miles and a rate. */
export interface ExpenseLineWrite {
  position: number;
  categoryId: string | null;
  description: string | null;
  /** Null on a foreign receipt line that waits for a rate; its original amount is then set. */
  amountMinor: bigint | null;
  vatRate: VatRate;
  vatMinor: bigint;
  miles: string | null;
  ratePence: number | null;
  taxableMinor: bigint;
  originalMinor: bigint | null;
  originalCurrency: string | null;
  /** Only per diem lines carry these. */
  meals?: PerDiemMeal[];
  perDiemPlaceId?: string | null;
}

/** An expense's own fields as its employee enters them, with its lines priced. */
export interface ExpenseFields {
  spendDate: string;
  merchant: string | null;
  description: string | null;
  people: number;
  /** Null while its lines wait for a rate. */
  totalMinor: bigint | null;
  totalCurrency: string;
  kind: ExpenseKind;
  lines: readonly ExpenseLineWrite[];
  mileage: MileageWrite | null;
  perDiem: PerDiemWrite | null;
  foreignCurrency: string | null;
  foreignTotalMinor: bigint | null;
  foreignRate: string | null;
  foreignSource: "ecb_daily" | "entered_rate" | "card_statement" | null;
  foreignRateDate: string | null;
  foreignFlag: "differs_from_reference" | null;
}
