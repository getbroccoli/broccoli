import type { RecordProperty, RecordPropertyValue } from "@getbroccoli/sdk/records";

/** The registered property of a permission object, as Settings lists it and grant validation checks it. */
export type PermissionObjectProperty = { name: string } & (
  | { values: readonly RecordPropertyValue[] }
  | { loadValues: NonNullable<RecordProperty["loadValues"]> }
);
