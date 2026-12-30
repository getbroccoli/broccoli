import type { SecurityContext } from "@getbroccoli/sdk/security";

/** How notifications read the person they email; the employees module fills it. */
export interface NotificationPeoplePort {
  /** The work email of the employee, null until they join (have a user); null when gone. */
  readRecipient(employeeId: string): Promise<{ email: string | null } | null>;
  /** The employee's own security context, as their user reads records; null when they have no user. */
  readRecipientSecurity(employeeId: string): Promise<SecurityContext | null>;
}
