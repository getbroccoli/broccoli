import { ApplicationError } from "@getbroccoli/sdk";
import type { PermissionObject, RecordAction, SecurityContext } from "@getbroccoli/sdk/security";

import { ASSET } from "./names";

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

/** Whether the caller reads every asset, not only the ones they or their reports hold. */
export async function readsEveryAsset(ctx: SecurityContext): Promise<boolean> {
  return (await ctx.recordScope(ASSET, "read")) === "all";
}
