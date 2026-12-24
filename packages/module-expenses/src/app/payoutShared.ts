import { ApplicationError, invalidInput, type Logger, parseUuid } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { FieldChange } from "@getbroccoli/sdk/records";
import { isInRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { claimRepository, type StoredClaim } from "../db";
import { CLAIM } from "./claimRecordType";

/** The id as Postgres returns it. One that is not a uuid is missing, and never reaches a query. */
export function parsedId(value: string, missing: string): string {
  const id = parseUuid(value);
  if (id === null) throw new ApplicationError("NOT_FOUND", missing);
  return id;
}

/** Ids the caller named, unique and ordered. */
export function parsedIds(
  values: readonly string[],
  max: number,
  field: string,
  missing: string,
): string[] {
  if (values.length === 0) throw invalidInput([{ field, code: "required" }]);
  if (values.length > max) throw invalidInput([{ field, code: "too_many" }]);
  return [...new Set(values.map((value) => parsedId(value, missing)))].sort();
}

/** NOT_FOUND when a claim is missing or out of scope; CONFLICT when one is not to pay. */
export async function refuseUnlessToPay(
  ctx: SecurityContext,
  claims: readonly StoredClaim[],
  ids: readonly string[],
): Promise<void> {
  const scope = await ctx.recordScope(CLAIM, "update");
  if (
    claims.length !== ids.length ||
    claims.some((claim) => !isInRecordScope(scope, claim.employeeId))
  ) {
    throw new ApplicationError("NOT_FOUND", "There is no such claim.");
  }
  if (claims.some((claim) => claim.status !== "to_pay")) {
    throw new ApplicationError("CONFLICT", "A claim is not waiting to be paid.");
  }
}

/** The claims locked in id order. NOT_FOUND when one is missing or out of scope. */
export async function lockedToPay(
  ctx: SecurityContext,
  tx: Tx,
  ids: readonly string[],
): Promise<StoredClaim[]> {
  const claims = await claimRepository(tx).lockByIds(ids);
  await refuseUnlessToPay(ctx, claims, ids);
  return claims;
}

/** Whether the caller may update this employee's claims. */
export async function mayUpdateClaim(ctx: SecurityContext, employeeId: string): Promise<boolean> {
  return isInRecordScope(await ctx.recordScope(CLAIM, "update"), employeeId);
}

/** The payment columns that changed, for the claim's history. */
export function paymentChanges(before: StoredClaim, after: StoredClaim): FieldChange[] {
  return (["status", "paidOn", "paymentMethod", "paymentReference", "paidTo"] as const).map(
    (field) => ({ field, oldValue: before[field], newValue: after[field] }),
  );
}

/** Logs a refused payment by its code, never the message a person wrote. */
export function logRefusal(logger: Logger, error: unknown, message: string): void {
  if (error instanceof ApplicationError) logger.warn({ code: error.code }, message);
}
