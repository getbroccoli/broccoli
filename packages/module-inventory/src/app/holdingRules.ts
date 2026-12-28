import { ApplicationError } from "@getbroccoli/sdk";
import { formatDay, parseCalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import type { SecurityContext } from "@getbroccoli/sdk/security";

interface Loan {
  holder: string;
  from?: string | null;
  returnBy?: string | null;
}

/** Refuses the caller as holder and a Return by before From. */
export function requireHandOut(ctx: SecurityContext, loan: Loan): void {
  const refusal = handOutRefusal(ctx, loan);
  if (refusal) throw refusal;
}

/** Why this loan can't be made, or null when it can. */
export function handOutRefusal(
  ctx: SecurityContext,
  { holder, from, returnBy }: Loan,
): ApplicationError | null {
  if (isCaller(ctx, holder)) return fieldRefusal("holder", "You can't hand an asset to yourself.");
  // Without a From, the day the loan began is unknown, as for an overdue one in an import.
  return from && returnBy && returnBy < from
    ? fieldRefusal("returnBy", `Return by can't be before ${shortDay(from)}.`)
    : null;
}

/** Whether this is the caller, or whoever acts as them. */
export function isCaller(ctx: SecurityContext, employeeId: string): boolean {
  return employeeId === ctx.user?.employeeId || employeeId === ctx.actor?.employeeId;
}

/** Refuses a day after today. */
export function requireNotLater(day: string, field: "from" | "until"): void {
  if (day > todayInLondon()) {
    throw fieldRefusal(field, "Pick today or an earlier day.");
  }
}

/** A refusal the dialog shows under `field`, in its own words. */
export function fieldRefusal(field: string, message: string): ApplicationError {
  return new ApplicationError("INVALID_INPUT", message, [{ field, code: "invalid", message }]);
}

/** A stored day in words, such as "24 Dec 2026". */
export function shortDay(day: string): string {
  return formatDay(parseCalendarDate(day)!);
}
