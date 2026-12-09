import { ApplicationError, invalidInput } from "@getbroccoli/sdk";

import type { StoredPermissionProfile } from "../../../core/security";

/** The version of a built-in profile kept as code; a write carrying it stores the profile's first row. */
export const CODE_UPDATED_AT = "1970-01-01T00:00:00.000Z";

/** The refusal when a write carries a version another writer already replaced. */
export const PROFILE_CONFLICT = "Someone changed this profile; reload to see their changes";

/** The `updatedAt` a write carries as the date it compares against; refuses one that is not a date. */
export function parseUpdatedAt(value: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw invalidInput([{ field: "updatedAt", code: "invalid" }]);
  }
  return date;
}

/** Whether a write carries the version of a built-in profile that has no row yet. */
export function isCodeVersion(date: Date): boolean {
  return date.getTime() === Date.parse(CODE_UPDATED_AT);
}

/** The conflict error a stale write answers with. */
export function profileConflict(): ApplicationError {
  return new ApplicationError("CONFLICT", PROFILE_CONFLICT);
}

/** Refuses a write whose built-in profile has no row yet and does not carry code's version. */
export function refuseMissingBuiltInRow(
  row: StoredPermissionProfile | null,
  expectedUpdatedAt: Date,
): void {
  if (row === null && !isCodeVersion(expectedUpdatedAt)) throw profileConflict();
}
