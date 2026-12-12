import { ApplicationError } from "@getbroccoli/sdk";
import type { RecordScope, SecurityContext } from "@getbroccoli/sdk/security";

/** The caller's employee read scope, required before checking employee or choice data. */
export async function requireEmployeeRead(
  ctx: SecurityContext,
): Promise<Exclude<RecordScope, "none">> {
  const scope = await ctx.recordScope("employee", "read");
  if (scope === "none") throw new ApplicationError("FORBIDDEN", "You are not allowed to do this.");
  return scope;
}
