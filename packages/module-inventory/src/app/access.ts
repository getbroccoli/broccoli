import { ApplicationError } from "@getbroccoli/sdk";
import {
  isWritableField,
  type PermissionObject,
  type RecordAction,
  type SecurityContext,
  type Subject,
} from "@getbroccoli/sdk/security";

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

/**
 * Whose record an asset is: its holder's, or for a stock asset nobody's id, so only a scope on
 * "all" reaches it, where a public record would reach every reader.
 */
export function assetSubject(holderId: string | null | undefined): Subject {
  return holderId ?? "00000000-0000-0000-0000-000000000000";
}

/** What managing an asset changes: a grant must cover these fields too. */
const MANAGED_FIELDS = ["condition", "location"];

/**
 * Which of these holders' assets the caller may manage, null for stock: update rights that reach
 * only some people must reach the holder and allow what taking back writes.
 */
export async function holdersInReach(
  ctx: SecurityContext,
  holderIds: readonly (string | null)[],
): Promise<(holderId: string | null) => boolean> {
  if ((await ctx.recordScope(ASSET, "update")) === "all") return () => true;
  const access = await ctx.recordAccess(ASSET, [...new Set(holderIds.map(assetSubject))]);
  return (holderId) => {
    const { canUpdate, writableFields } = access.get(assetSubject(holderId))!;
    return canUpdate && MANAGED_FIELDS.every((field) => isWritableField(writableFields, field));
  };
}

/** Refuses a caller who may not manage an asset `holderId` holds, as `holdersInReach` decides. */
export async function requireHolderInReach(
  ctx: SecurityContext,
  holderId: string | null | undefined,
): Promise<void> {
  const holder = holderId ?? null;
  if (!(await holdersInReach(ctx, [holder]))(holder)) {
    throw new ApplicationError("FORBIDDEN", "You are not allowed to do this.");
  }
}

/** Whether the caller reads every asset, not only the ones they or their reports hold. */
export async function readsEveryAsset(ctx: SecurityContext): Promise<boolean> {
  return (await ctx.recordScope(ASSET, "read")) === "all";
}
