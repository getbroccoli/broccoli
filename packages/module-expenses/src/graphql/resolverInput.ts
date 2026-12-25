import { invalidInput } from "@getbroccoli/sdk";
import { parseCalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import { toEnum } from "@getbroccoli/sdk/graphql";
import { parseMoneyAmount } from "@getbroccoli/sdk/money";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type {
  ExpenseInput,
  ExpenseService,
  MileageInput,
  MileageRateInput,
  PerDiemInput,
  PerDiemRateChange,
  StoredPerDiemSettings,
} from "../app";
import { canUndoFromList, type LimitAction, type LimitBasis, type VatRate } from "../domain";
import type {
  ExpenseForeignInput,
  ExpenseLineInput,
  MileageInput as MileageGraphInput,
  MileageQuoteInput,
  MileageRateInput as MileageRateGraphInput,
  MileageUpdateInput,
  PerDiemInput as PerDiemGraphInput,
  PerDiemRateInput,
  PerDiemSettingsInput,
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

export function perDiemInput(input: Omit<PerDiemGraphInput, "id">): PerDiemInput {
  return {
    description: input.description ?? null,
    leaveAt: input.leaveAt,
    returnAt: input.returnAt,
    placeId: input.placeId ?? null,
    meals: lower(input.meals) ?? [],
    days:
      input.days?.map((day) => ({ placeId: day.placeId ?? null, meals: lower(day.meals) ?? [] })) ??
      null,
  };
}

export function perDiemRateInput(input: PerDiemRateInput): PerDiemRateChange {
  return {
    id: input.id,
    over5hMinor: minorInput("over5hMinor", input.over5hMinor),
    over10hMinor: minorInput("over10hMinor", input.over10hMinor),
    fullDayMinor: minorInput("fullDayMinor", input.fullDayMinor),
  };
}

export function perDiemSettingsInput(input: PerDiemSettingsInput): StoredPerDiemSettings {
  return {
    ...input,
    ukFiveHourMinor: minorInput("ukFiveHourMinor", input.ukFiveHourMinor),
    ukTenHourMinor: minorInput("ukTenHourMinor", input.ukTenHourMinor),
    ukFifteenHourMinor: minorInput("ukFifteenHourMinor", input.ukFifteenHourMinor),
    ukLateMinor: minorInput("ukLateMinor", input.ukLateMinor),
  };
}

function minorInput(field: string, digits: string): bigint {
  if (!/^\d{1,12}$/.test(digits)) throw invalidInput([{ field, code: "invalid" }]);
  return BigInt(digits);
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
  people?: number | null;
  lines: readonly ExpenseLineInput[];
  foreign?: ExpenseForeignInput | null;
}): ExpenseInput {
  return {
    spendDate: input.spendDate,
    merchant: input.merchant,
    description: input.description ?? null,
    ...(input.people != null ? { people: input.people } : {}),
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

/** The three columns of a category limit. All null when there is no limit. */
export interface CategoryLimitColumns {
  limitAmountMinor: bigint | null;
  limitBasis: LimitBasis | null;
  limitAction: LimitAction | null;
}

const NO_LIMIT: CategoryLimitColumns = {
  limitAmountMinor: null,
  limitBasis: null,
  limitAction: null,
};

/** The limit GraphQL stored, or three nulls when the input clears it. */
export async function categoryLimit(
  ctx: SecurityContext,
  expenses: Pick<ExpenseService, "readCurrency">,
  limit: { amount: string; basis: string; action: string } | null,
): Promise<CategoryLimitColumns> {
  if (!limit) return NO_LIMIT;
  const money = parseMoneyAmount(limit.amount, await expenses.readCurrency(ctx));
  if (!money || money.minor <= 0n) throw invalidInput([{ field: "limit", code: "invalid" }]);
  return {
    limitAmountMinor: money.minor,
    limitBasis: limit.basis.toLowerCase() as LimitBasis,
    limitAction: limit.action.toLowerCase() as LimitAction,
  };
}

/** A category's limit for the screen, or null when it has none. */
export async function categoryLimitField(
  category: CategoryLimitColumns,
  currency: () => Promise<string>,
) {
  if (
    category.limitAmountMinor === null ||
    category.limitBasis === null ||
    category.limitAction === null
  ) {
    return null;
  }
  return {
    amount: { minor: category.limitAmountMinor, currency: await currency() },
    basis: toEnum(category.limitBasis),
    action: toEnum(category.limitAction),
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
