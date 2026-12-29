import type { BookingPreview, EmployeeTimeOffType, OwnTimeOffMode } from "../app";

/** What the leave tools answer: the shapes agents read, and how time off's records become them. */

/** How asking for one's own time off of a type goes. */
export type WhenYouAsk = "BOOKED_STRAIGHT_AWAY" | "ASK_FOR_APPROVAL" | "NOT_ALLOWED";

export interface LeaveBalance {
  today: string;
  types: LeaveType[];
  /** Why there are no types, such as a caller without an employee; null otherwise. */
  reason: string | null;
}

export interface LeaveType {
  timeOffTypeId: string;
  name: string;
  whenYouAsk: WhenYouAsk;
  balance: "FROM_ALLOWANCE" | "UNLIMITED" | "NO_BALANCE";
  periodStart: string;
  periodEnd: string;
  /** The day the type starts for the person; null once it has. */
  startsOn: string | null;
  entitlement: number | null;
  carriedOver: number | null;
  bankHolidays: number | null;
  used: number;
  waiting: number;
  remaining: number | null;
}

export interface LeaveInput {
  timeOffTypeId: string;
  startDate: string;
  endDate: string;
  halfDays?: { date: string; dayPart: "MORNING" | "AFTERNOON" }[];
}

export interface LeaveRequestInput extends LeaveInput {
  note?: string;
  /** The total the person was shown and agreed to. */
  expectedDays: number;
}

export interface LeavePreview {
  whenYouAsk: WhenYouAsk;
  days: { date: string; dayPart: "FULL_DAY" | "MORNING" | "AFTERNOON"; cost: number }[];
  totalDays: number;
  balances: {
    periodStart: string;
    periodEnd: string;
    remainingBefore: number | null;
    remainingAfter: number | null;
  }[];
  refusal: { reason: string; date: string | null } | null;
}

export interface LeaveRequestResult {
  /** `ENDED_WITH_NO_DECISION` when nobody could approve it, so it ended as it was saved. */
  outcome: "PENDING_APPROVAL" | "BOOKED" | "ENDED_WITH_NO_DECISION" | "REJECTED_BY_APPROVER";
  timeOffId: string;
  totalDays: number;
}

export const WHEN_YOU_ASK = {
  booked_straight_away: "BOOKED_STRAIGHT_AWAY",
  requested_with_approval: "ASK_FOR_APPROVAL",
  refused: "NOT_ALLOWED",
} as const satisfies Record<OwnTimeOffMode, WhenYouAsk>;

const BALANCES = {
  balance_from_allowance: "FROM_ALLOWANCE",
  unlimited_balance: "UNLIMITED",
  no_balance: "NO_BALANCE",
} as const satisfies Record<EmployeeTimeOffType["balance"], LeaveType["balance"]>;

export function bookingOf({ timeOffTypeId, startDate, endDate, halfDays }: LeaveInput) {
  return {
    timeOffTypeId,
    startDate,
    endDate,
    halfDays: (halfDays ?? []).map(({ date, dayPart }) => ({
      date,
      dayPart: dayPart === "MORNING" ? ("morning" as const) : ("afternoon" as const),
    })),
  };
}

export function leaveTypeOf(type: EmployeeTimeOffType, whenYouAsk: WhenYouAsk): LeaveType {
  return {
    timeOffTypeId: type.timeOffType.id,
    name: type.timeOffType.name,
    whenYouAsk,
    balance: BALANCES[type.balance],
    periodStart: type.periodStart,
    periodEnd: type.periodEnd,
    startsOn: type.startsOn,
    entitlement: type.entitlement,
    carriedOver: type.carriedOver,
    bankHolidays: type.bankHolidays,
    used: type.used,
    waiting: type.waiting,
    remaining: type.remaining,
  };
}

export function previewOf(preview: BookingPreview, whenYouAsk: WhenYouAsk): LeavePreview {
  return {
    whenYouAsk,
    days: preview.days.map(({ date, dayPart, cost }) => ({
      date,
      dayPart:
        dayPart === "full_day" ? "FULL_DAY" : dayPart === "morning" ? "MORNING" : "AFTERNOON",
      cost,
    })),
    totalDays: preview.cost,
    balances: preview.balances.map(
      ({ periodStart, periodEnd, remainingBefore, remainingAfter }) => ({
        periodStart,
        periodEnd,
        remainingBefore,
        remainingAfter,
      }),
    ),
    refusal: preview.refusal && { reason: preview.refusal.reason, date: preview.refusal.date },
  };
}

/** What saving one's own time off ended in, from where it stood just after the save. */
export function requestOutcomeOf(
  status: "pending_approval" | "approved" | "rejected" | "cancelled",
): LeaveRequestResult["outcome"] {
  return REQUEST_OUTCOMES[status];
}

const REQUEST_OUTCOMES = {
  pending_approval: "PENDING_APPROVAL",
  approved: "BOOKED",
  // Decided between the save and its read.
  rejected: "REJECTED_BY_APPROVER",
  // An approval with nobody to decide it ends before the commit, cancelling the request.
  cancelled: "ENDED_WITH_NO_DECISION",
} as const;
