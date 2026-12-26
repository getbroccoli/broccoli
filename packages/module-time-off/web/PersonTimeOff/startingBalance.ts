import type {
  CarriedOverDaysPreviewInput,
  CarryOverLeaveYear,
  OpeningBalancePreviewInput,
  PersonTimeOff_EmployeeFragment,
} from "../__generated__/graphql";
import { parseSignedDays } from "./allowanceHistoryText";
import { type LeaveYear, leaveYearAfter } from "./leaveYear";

type TimeOffType = NonNullable<PersonTimeOff_EmployeeFragment["timeOffTypes"]>[number];

/** Whether the admin knows the days brought from last year, or only what is left in all. */
export type StartingBalanceKind = "EXTRA_DAYS" | "ALL_LEFT";

/** What the dialog's fields hold. */
export interface StartingBalanceDraft {
  kind: StartingBalanceKind;
  leaveYear: CarryOverLeaveYear;
  days: string;
  /** The last day to use the extra days; "" when they do not expire. */
  useBy: string;
  /** The day the days left are counted on. */
  asOf: string;
}

/** The change a draft asks for, ready to preview; null while it is not complete. */
export type StartingBalanceChange =
  | { kind: "EXTRA_DAYS"; input: CarriedOverDaysPreviewInput }
  | { kind: "ALL_LEFT"; input: OpeningBalancePreviewInput };

/** The dates a leave year's fields start with and may hold. */
export interface StartingBalanceDates {
  period: LeaveYear;
  useBy: string;
  asOf: string;
  lastAsOf: string;
}

/** The dates for the balance's own leave year or the next, whose days left count from its first day. */
export function startingBalanceDates(
  type: Pick<TimeOffType, "periodStart" | "periodEnd" | "carryOverExpiry" | "nextCarryOver">,
  leaveYear: CarryOverLeaveYear,
  today: string,
): StartingBalanceDates {
  const current = { start: type.periodStart, end: type.periodEnd };
  if (leaveYear === "NEXT_LEAVE_YEAR") {
    const period = leaveYearAfter(current);
    const useBy = type.nextCarryOver?.expiresOn ?? "";
    return { period, useBy, asOf: period.start, lastAsOf: period.start };
  }
  const latest = today > current.start ? today : current.start;
  return {
    period: current,
    useBy: type.carryOverExpiry?.date ?? "",
    asOf: latest,
    lastAsOf: latest,
  };
}

export function startingBalanceChange(
  allowanceId: string,
  { kind, leaveYear, days: text, useBy, asOf }: StartingBalanceDraft,
): StartingBalanceChange | null {
  const days = parseSignedDays(text);
  if (days === null || (kind === "EXTRA_DAYS" && days < 0)) {
    return null;
  }
  return kind === "EXTRA_DAYS"
    ? { kind, input: { allowanceId, leaveYear, days, useBy: useBy || null } }
    : { kind, input: { allowanceId, daysLeft: days, asOf } };
}
