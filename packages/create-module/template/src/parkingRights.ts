import { ApplicationError } from "@getbroccoli/sdk";
import {
  isInRecordScope,
  type PermissionObject,
  type RecordAction,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

/** Refuses a person who may not `action` the records of `object`; these are about nobody, so only a scope holding "public", such as "all", reaches them. Runs first, so a refused person learns nothing of a record. */
export async function requireRight(
  ctx: SecurityContext,
  object: PermissionObject,
  action: RecordAction,
  refusal: string,
): Promise<void> {
  if (!isInRecordScope(await ctx.recordScope(object, action), "public")) {
    throw new ApplicationError("FORBIDDEN", refusal);
  }
}
