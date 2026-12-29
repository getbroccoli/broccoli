// What this module adds to core's shared registries.

import type { CalendarDate } from "@getbroccoli/sdk/dates";

import type { EmailBankDetailsChangedJob } from "./bankAccounts/emailBankDetailsChangedJob";
import type { SendInviteJob } from "./invites/sendInviteJob";

declare module "@getbroccoli/sdk/jobs" {
  interface Jobs {
    "employees.sendInvite": SendInviteJob;
    /** Tells a person their bank details changed; it holds no details. */
    "employees.emailBankDetailsChanged": EmailBankDetailsChangedJob;
  }
}

declare module "@getbroccoli/sdk/events" {
  interface DomainEvents {
    /** People added individually, by import approval or with the demo, in one transaction. */
    "employees.added": { employeeIds: string[] };
    /** The person's first employment now starts on this date, or has no known start date. */
    "employees.start_date_changed": {
      employeeId: string;
      startDate: CalendarDate | null;
      previousStartDate: CalendarDate | null;
    };
    /** The person's latest employment now ends on this date, its last day, or has no end. */
    "employees.end_date_changed": {
      employeeId: string;
      endDate: CalendarDate | null;
      previousEndDate: CalendarDate | null;
    };
    /**
     * The working weeks of these employees may have changed from `from` on, null from the
     * beginning; a reader recalculates what depends on them from that date.
     */
    "employees.working_pattern_changed": { employeeIds: string[]; from: CalendarDate | null };
    /**
     * These employees moved to other terms from `from`, so their working weeks and time off rules
     * may have changed from then on.
     */
    "employees.terms_changed": { employeeIds: string[]; from: CalendarDate };
    /**
     * This manager no longer manages these people, who have another one or none; not published for
     * a person's first manager. A deleted manager is gone when it arrives.
     */
    "employees.manager_changed": { employeeIds: string[]; previousManagerId: string };
  }
}

declare module "@getbroccoli/sdk/records" {
  interface RecordTypes {
    employee: true;
    /** A person's own working pattern changes; the record id is the employee's. */
    working_pattern: true;
    /** A set of terms; the record id is the terms'. */
    terms: true;
    /** A place people work; the record id is the location's. */
    location: true;
    /** A named part of the company; the record id is the department's. */
    department: true;
  }
  interface CauseKinds {
    /** The person's manager was removed, so they have none; the line's `manager` change names them. No ref. */
    MANAGER_REMOVED: true;
    /** An admin invited the person to sign in, or made them a new link; the ref is the invite. */
    INVITE_SENT: true;
    /** An admin cancelled the person's open invite; the ref is the invite. */
    INVITE_CANCELLED: true;
    /** The person accepted their invite and signed in for the first time; the ref is the invite. */
    INVITE_ACCEPTED: true;
    /** Turning time off on set up the terms, in setup or the demo. No ref. */
    TIME_OFF_TURNED_ON: true;
  }
}
