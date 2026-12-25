import { ApplicationError } from "../applicationError";
import type { SecurityContext } from "./securityContext";

/** The caller's own employee id; throws `FORBIDDEN` with `refusal` when the caller is no employee. */
export function requireEmployee(ctx: SecurityContext, refusal: string): string {
  const employeeId = ctx.user?.employeeId;
  if (!employeeId) throw new ApplicationError("FORBIDDEN", refusal);
  return employeeId;
}
