import { type FieldError, invalidInput } from "@getbroccoli/sdk";
import {
  addDays,
  type CalendarDate,
  isWithin,
  laterOf,
  parseCalendarDate,
} from "@getbroccoli/sdk/dates";

import type { Allowance, SetByAdminLine } from "../db";
import type { CarriedOverDaysInput, OpeningBalanceInput } from "./carryOverService";
import { parseDays } from "./currentCard";

/** A total to bring one of the person's leave years to. */
export interface BalanceChange {
  causeKind: SetByAdminLine["causeKind"];
  /** A day of the leave year it changes. */
  leaveYearDate: CalendarDate;
  days: number;
  /** The last day to use the carried days, or the opening balance's date. */
  causeRef: CalendarDate | null;
}

/** The days carried in, 0 or more, and their last day. */
export function carriedOverDaysChange(
  { leaveYearStart, leaveYearEnd }: Allowance,
  { leaveYear, days, useBy }: Pick<CarriedOverDaysInput, "leaveYear" | "days" | "useBy">,
): BalanceChange {
  const errors: FieldError[] = [];
  const total = parseDays("days", days, errors);
  if (total.lt(0)) {
    errors.push({ field: "days", code: "out_of_range" });
  }
  const lastDay = useBy === null ? null : parseCalendarDate(useBy);
  if (lastDay === undefined) {
    errors.push({ field: "useBy", code: "invalid" });
  }
  if (lastDay === undefined || errors.length > 0) {
    throw invalidInput(errors);
  }
  return {
    causeKind: "carried_over_days_set",
    leaveYearDate: leaveYear === "next_leave_year" ? addDays(leaveYearEnd, 1) : leaveYearStart,
    days: total.toNumber(),
    causeRef: lastDay,
  };
}

/** All the days left on a date: this leave year's up to today, or the next one's first day. */
export function openingBalanceChange(
  { leaveYearStart, leaveYearEnd }: Allowance,
  { daysLeft, asOf }: Pick<OpeningBalanceInput, "daysLeft" | "asOf">,
  today: CalendarDate,
): BalanceChange {
  const errors: FieldError[] = [];
  const total = parseDays("daysLeft", daysLeft, errors);
  const date = parseCalendarDate(asOf);
  const nextStart = addDays(leaveYearEnd, 1);
  // Before the leave year starts, as for someone who joins later, only its first day can be meant.
  const lastDate = laterOf(today, leaveYearStart);
  if (date === undefined) {
    errors.push({ field: "asOf", code: "invalid" });
  } else if (date !== nextStart && !isWithin(date, leaveYearStart, lastDate)) {
    errors.push({ field: "asOf", code: "out_of_range" });
  }
  if (date === undefined || errors.length > 0) {
    throw invalidInput(errors);
  }
  return {
    causeKind: "opening_balance_set",
    leaveYearDate: date,
    days: total.toNumber(),
    causeRef: date,
  };
}
