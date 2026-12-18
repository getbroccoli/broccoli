import { parseCalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";

import type { ExpenseInput, MileageInput, MileageRateInput } from "../app";
import { canUndoFromList, type VatRate } from "../domain";
import type {
  ExpenseForeignInput,
  ExpenseLineInput,
  MileageInput as MileageGraphInput,
  MileageQuoteInput,
  MileageRateInput as MileageRateGraphInput,
  MileageUpdateInput,
} from "./resolvers.gen";

export function journeyInput(
  input: MileageGraphInput | MileageQuoteInput | Omit<MileageUpdateInput, "id">,
): MileageInput {
  return {
    spendDate: input.spendDate,
    origin: input.origin,
    destination: input.destination,
    returnJourney: input.returnJourney,
    miles: input.miles,
    vehicle: input.vehicle.toLowerCase(),
    passengers: input.passengers,
    purpose: input.purpose ?? null,
  };
}

export function quoteInput(input: MileageQuoteInput) {
  return { ...journeyInput(input), expenseId: input.expenseId ?? null };
}

export function rateInput(input: MileageRateGraphInput): MileageRateInput {
  return {
    vehicle: input.vehicle.toLowerCase(),
    companyFirstPence: input.companyFirstPence,
    companyAbovePence: input.companyAbovePence,
  };
}

export function lower<Status extends string>(
  statuses: readonly Status[] | null | undefined,
): Lowercase<Status>[] | null {
  return statuses?.map((status) => status.toLowerCase() as Lowercase<Status>) ?? null;
}

/** Undo paid shows on the list for a claim paid within the last 30 days. */
export function undoFromList(status: string, paidOn: string | null): boolean {
  const day = status === "paid" && paidOn ? parseCalendarDate(paidOn) : undefined;
  return day ? canUndoFromList(day, todayInLondon()) : false;
}

export function expenseInput(input: {
  spendDate: string;
  merchant: string;
  description?: string | null;
  lines: readonly ExpenseLineInput[];
  foreign?: ExpenseForeignInput | null;
}): ExpenseInput {
  return {
    spendDate: input.spendDate,
    merchant: input.merchant,
    description: input.description ?? null,
    lines: input.lines.map((line) => ({
      categoryId: line.categoryId,
      description: line.description ?? null,
      vatRate: line.vatRate.toLowerCase() as VatRate,
      ...(line.amount != null ? { amount: line.amount } : {}),
      ...(line.original != null ? { original: line.original } : {}),
    })),
    ...(input.foreign ? { foreign: foreignInput(input.foreign) } : {}),
  };
}

function foreignInput(foreign: ExpenseForeignInput): NonNullable<ExpenseInput["foreign"]> {
  return {
    currency: foreign.currency,
    source: foreign.source.toLowerCase() as NonNullable<ExpenseInput["foreign"]>["source"],
    ...(foreign.rate != null ? { rate: foreign.rate } : {}),
    ...(foreign.chargedTotal != null ? { chargedTotal: foreign.chargedTotal } : {}),
  };
}
