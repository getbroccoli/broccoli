import Big from "big.js";
import { addDays, addYears, type CalendarDate } from "@getbroccoli/sdk/dates";

/** What happens to days left when a leave year ends. */
export interface CarryOverRule {
  /** The most days that carry into the next leave year; 0 carries none, null has no limit. */
  maxDays: number | null;
  /** The last day of the year to use them; null when they do not expire. */
  useBy: { month: number; day: number } | null;
}

/** The rule of a policy that carries nothing over. */
export const NO_CARRY_OVER: CarryOverRule = { maxDays: 0, useBy: null };

/** What an allowance's carried-over days, or the ones that expired, should add up to. */
export interface CarryOverLine {
  kind: "carried_over" | "carry_over_expired";
  allowanceRuleId: null;
  bankHolidayDate: null;
  amount: string;
  /** The line's effective date. */
  firstDate: CalendarDate;
}

/** A leave year's days, as they carry into the next one. */
export function carriedInto({
  remaining,
  lapsed,
  maxDays,
}: {
  remaining: number;
  /** Carried days whose last day was the year's last: they are gone, though no line says so. */
  lapsed: number;
  maxDays: number | null;
}): number {
  const left = Math.max(0, Big(remaining).minus(lapsed).toNumber());
  return maxDays === null ? left : Math.min(left, maxDays);
}

/** The first `useBy` day after a leave year ends. */
export function useByDateAfter(
  { month, day }: NonNullable<CarryOverRule["useBy"]>,
  leaveYearEnd: CalendarDate,
): CalendarDate {
  const pad = (value: number) => String(value).padStart(2, "0");
  const sameYear = `${leaveYearEnd.slice(0, 4)}-${pad(month)}-${pad(day)}` as CalendarDate;
  return sameYear > leaveYearEnd ? sameYear : addYears(sameYear, 1);
}

/**
 * The carried days and, once their last day has passed, minus the ones leave up to that day did
 * not use; 0 when none, so days that expired can come back. A leave year that ends with them has
 * no later day to expire them on.
 */
export function carryOverLines({
  leaveYear,
  days,
  expiresOn,
  usedFrom,
  booked,
  today,
}: {
  leaveYear: { start: CalendarDate; end: CalendarDate };
  days: number;
  expiresOn: CalendarDate | null;
  /** Leave from this day uses them: the year's start, or the opening balance's date. */
  usedFrom: CalendarDate;
  /** What each booked day of the leave year costs, as negative days. */
  booked: readonly { firstDate: CalendarDate; amount: string }[];
  today: CalendarDate;
}): CarryOverLine[] {
  const expired = expiresOn !== null && expiresOn < today && expiresOn < leaveYear.end;
  return [
    lineOf("carried_over", Big(days), leaveYear.start),
    expired
      ? lineOf(
          "carry_over_expired",
          Big(unusedCarriedDays({ days, expiresOn, usedFrom, booked })).neg(),
          addDays(expiresOn, 1),
        )
      : lineOf("carry_over_expired", Big(0), today),
  ];
}

/** The carried days that leave up to their last day has not used. */
export function unusedCarriedDays({
  days,
  expiresOn,
  usedFrom,
  booked,
}: Pick<Parameters<typeof carryOverLines>[0], "days" | "usedFrom" | "booked"> & {
  expiresOn: CalendarDate;
}): number {
  const used = booked
    .filter(({ firstDate }) => usedFrom <= firstDate && firstDate <= expiresOn)
    .reduce((sum, { amount }) => sum.minus(amount), Big(0));
  return Math.max(0, Big(days).minus(used).toNumber());
}

function lineOf(kind: CarryOverLine["kind"], amount: Big, firstDate: CalendarDate): CarryOverLine {
  return {
    kind,
    allowanceRuleId: null,
    bankHolidayDate: null,
    amount: amount.toString(),
    firstDate,
  };
}
