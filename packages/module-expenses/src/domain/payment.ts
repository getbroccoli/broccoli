import { invalidInput } from "@getbroccoli/sdk";
import { addDays, type CalendarDate } from "@getbroccoli/sdk/dates";

import { parseDay } from "./day";

/** How Finance paid a claim, outside Broccoli. */
export const PAYMENT_METHODS = ["bank_transfer", "payroll", "other"] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Most characters of a payment reference. */
export const MAX_REFERENCE_LENGTH = 35;

/** Most characters of a reason for undoing a payment or sending an expense back. */
export const MAX_REASON_LENGTH = 500;

/** Most claims one Mark paid action takes. */
export const MAX_PAID_CLAIMS = 50;

/** Most expenses one Send back action takes. */
export const MAX_SENT_BACK = 100;

/** How many days after the paid-on date the list still offers Undo paid. */
const UNDO_LIST_DAYS = 30;

/**
 * The account as a claim stores it when paid by bank transfer: sort code and the last four digits,
 * never the full number, such as "20-15-75 ••••1234". Digits are stored as six and eight.
 */
export function paidToSnapshot(sortCode: string, accountNumber: string): string {
  return `${sortCode.slice(0, 2)}-${sortCode.slice(2, 4)}-${sortCode.slice(4, 6)} ••••${accountNumber.slice(-4)}`;
}

/** A paid-on day that is not after `today`; a missing or future day is refused. */
export function parsePaidOn(value: string, today: CalendarDate): CalendarDate {
  const paidOn = parseDay(value);
  if (!paidOn) throw invalidInput([{ field: "paidOn", code: "date" }]);
  if (paidOn > today) throw invalidInput([{ field: "paidOn", code: "future" }]);
  return paidOn;
}

/** A known payment method. */
export function parsePaymentMethod(value: string): PaymentMethod {
  if ((PAYMENT_METHODS as readonly string[]).includes(value)) return value as PaymentMethod;
  throw invalidInput([{ field: "method", code: "unknown" }]);
}

/** A reference with surrounding space removed; blank is none, and one past 35 characters is refused. */
export function parseReference(value: string | null): string | null {
  if (value === null) return null;
  const reference = value.trim();
  if (!reference) return null;
  if (reference.length > MAX_REFERENCE_LENGTH) {
    throw invalidInput([{ field: "reference", code: "too_long" }]);
  }
  return reference;
}

/** A reason with surrounding space removed; blank or past 500 characters is refused. */
export function parseReason(value: string): string {
  const reason = value.trim();
  if (!reason) throw invalidInput([{ field: "reason", code: "required" }]);
  if (reason.length > MAX_REASON_LENGTH)
    throw invalidInput([{ field: "reason", code: "too_long" }]);
  return reason;
}

/** Whether the claims list offers Undo paid: the paid-on day is within the last 30 days, today included. */
export function canUndoFromList(paidOn: CalendarDate, today: CalendarDate): boolean {
  return paidOn <= today && paidOn >= addDays(today, -UNDO_LIST_DAYS);
}
