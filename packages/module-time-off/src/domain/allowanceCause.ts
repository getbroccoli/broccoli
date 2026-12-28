import type { CalendarDate } from "@getbroccoli/sdk/dates";

/** Why the engine appended a line, with the id or date it points at. */
export type AllowanceCause =
  | {
      kind: "START_DATE_CHANGED";
      /** The new start remains the stored cause reference. */
      ref: CalendarDate | null;
      previousStartDate: CalendarDate | null;
    }
  | {
      kind: "END_DATE_CHANGED";
      /** The new last day of employment; null when it was removed. */
      ref: CalendarDate | null;
      previousEndDate: CalendarDate | null;
    }
  | {
      kind: "TIME_OFF_RULES_CHANGED";
      /** `<policy id>:<date>`: the policy and the date its change applies from. */
      ref: string;
      /** The date the change applies from; allowances change from then on. */
      from: CalendarDate;
    }
  | {
      kind:
        | "TIME_OFF_TURNED_ON"
        | "EMPLOYEE_ADDED"
        | "WORKING_PATTERN_CHANGED"
        | "TERMS_CHANGED"
        | "LEAVE_YEAR_STARTED"
        | "DAILY_CHECK"
        | "TIME_OFF_BOOKED"
        | "TIME_OFF_APPROVED"
        | "TIME_OFF_CANCELLED"
        | "CARRIED_OVER_DAYS_SET"
        | "OPENING_BALANCE_SET";
      /** The terms id, employee id, time off id or date the cause names; null when it names none. */
      ref: string | null;
    };
