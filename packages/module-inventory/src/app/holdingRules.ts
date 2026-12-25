import { ApplicationError } from "@getbroccoli/sdk";
import { formatDay, parseCalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import type { SecurityContext } from "@getbroccoli/sdk/security";

/** Refuses the caller as holder, a From after today and a Return by before From. */
export function requireHandOut(
  ctx: SecurityContext,
  { holder, from, returnBy }: { holder: string; from?: string | null; returnBy?: string | null },
): void {
  if (isCaller(ctx, holder)) {
    throw fieldRefusal("holder", "You can't hand an asset to yourself.");
  }
  if (from) requireNotLater(from, "from");
  // Without a From, the day the loan began is unknown, as for an overdue one in an import.
  if (from && returnBy && returnBy < from) {
    throw fieldRefusal("returnBy", `Return by can't be before ${shortDay(from)}.`);
  }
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

/** A stored day in words, such as "Thu 24 Dec", or "24 Dec 2025" for one of another year. */
export function shortDay(day: string): string {
  return formatDay(parseCalendarDate(day)!, todayInLondon());
}
