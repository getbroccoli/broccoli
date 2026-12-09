import { invalidInput } from "@broccoli/sdk";

/** The version of a built-in profile kept as code; a save carrying it inserts the profile's row. */
export const CODE_UPDATED_AT = "1970-01-01T00:00:00.000Z";

/** The refusal when a save carries a version another writer already replaced. */
export const PROFILE_CONFLICT = "Someone changed this profile; reload to see their changes";

/** The `updatedAt` a save carries as the date it compares against; refuses one that is not a date. */
export function parseUpdatedAt(value: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw invalidInput([{ field: "updatedAt", code: "invalid" }]);
  }
  return date;
}

/** Whether a save carries the version of a built-in profile that has no row yet. */
export function isCodeVersion(date: Date): boolean {
  return date.getTime() === Date.parse(CODE_UPDATED_AT);
}
