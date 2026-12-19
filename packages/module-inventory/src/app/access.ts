import { ApplicationError } from "@getbroccoli/sdk";
import type { PermissionObject, RecordAction, SecurityContext } from "@getbroccoli/sdk/security";

/** Refuses a caller whose grants for `action` on `object` do not reach every record. */
export async function requireEvery(
  ctx: SecurityContext,
  object: PermissionObject,
  action: RecordAction,
): Promise<void> {
  if ((await ctx.recordScope(object, action)) !== "all") {
    throw new ApplicationError("FORBIDDEN", "You are not allowed to do this.");
  }
}
