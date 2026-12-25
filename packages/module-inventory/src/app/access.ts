import { ApplicationError } from "@getbroccoli/sdk";
import {
  isWritableField,
  type PermissionObject,
  type RecordAction,
  type SecurityContext,
  type Subject,
} from "@getbroccoli/sdk/security";

import { CHANGED_FIELDS } from "../domain";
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

/** For which of these holders, null for stock, the caller may change all of `fields` on their assets. */
export async function holdersInReach(
  ctx: SecurityContext,
  holderIds: readonly (string | null)[],
  fields: readonly string[],
): Promise<(holderId: string | null) => boolean> {
  const access = await ctx.recordAccess(ASSET, [...new Set(holderIds.map(assetSubject))]);
  return (holderId) => {
    const { canUpdate, writableFields } = access.get(assetSubject(holderId))!;
    return canUpdate && fields.every((field) => isWritableField(writableFields, field));
  };
}

/**
 * Refuses a caller who may not manage an asset `holderId` holds: update rights that reach only some
 * people must reach the holder and allow what taking back writes.
 */
export async function requireHolderInReach(
  ctx: SecurityContext,
  holderId: string | null | undefined,
): Promise<void> {
  if ((await ctx.recordScope(ASSET, "update")) === "all") return;
  const holder = holderId ?? null;
  if (!(await holdersInReach(ctx, [holder], CHANGED_FIELDS.takeBack))(holder)) {
    throw new ApplicationError("FORBIDDEN", "You are not allowed to do this.");
  }
}

/** Whether the caller reads every asset, not only the ones they or their reports hold. */
export async function readsEveryAsset(ctx: SecurityContext): Promise<boolean> {
  return (await ctx.recordScope(ASSET, "read")) === "all";
}
