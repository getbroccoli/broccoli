import type { Tx } from "@getbroccoli/sdk/db";
import {
  recordPropertyValues,
  recordValueOf,
  type RecordPropertyReach,
  type RecordPropertyRow,
  type RecordTypeRegistration,
} from "@getbroccoli/sdk/records";
import { isInRecordScope, type RecordAction, type RecordValue } from "@getbroccoli/sdk/security";

/** The authorization facts for an existing scoped record, locked when read in a transaction. */
export async function recordFacts(
  registration: Extract<RecordTypeRegistration, { permissions: unknown }>,
  id: string,
  tx?: Tx,
) {
  const { property } = registration;
  if (!property) {
    const subject = (await registration.subjectsOf([id], tx)).get(id);
    return subject === undefined
      ? null
      : { subject, record: undefined, storedValue: undefined, loaded: undefined };
  }
  const row = (await property.readRecords([id], tx)).get(id);
  if (!row) return null;
  const values = await recordPropertyValues(property, tx);
  return {
    subject: row.subject ?? "public",
    record: recordValueOf(property, values, effectiveValue(row)),
    storedValue: row.value,
    loaded: row.record,
  };
}

/** Identifiers for a refusal. A metadata read failure must preserve the original refusal (RULE31). */
export async function recordRefusalDetails(
  registration: RecordTypeRegistration | undefined,
  recordId: string | undefined,
  action: RecordAction,
) {
  const scoped = registration && "permissions" in registration ? registration : undefined;
  const details = {
    action,
    object: scoped?.permissions.object,
    recordId,
    property: scoped?.property?.name,
  };
  if (!scoped?.property || !recordId) return details;
  try {
    return { ...details, ...recordValueDetails((await recordFacts(scoped, recordId))?.record) };
  } catch {
    return { ...details, valueStatus: "unavailable" };
  }
}

/** The registered key or a fixed outcome, safe to log. */
export function recordValueDetails(value: RecordValue | undefined) {
  return !value || value.unregistered ? { valueStatus: "unregistered" } : { value: value.value };
}

/** An unassigned private record needs the unnamed reach even when its value is registered. */
export function effectiveValue(row: RecordPropertyRow | undefined): string | null {
  return row?.subject == null ? null : row.value;
}

/** Whether the caller can read this row, including a gone record when unnamed reach allows it. */
export function readableRecordValue(
  reach: RecordPropertyReach,
  row: RecordPropertyRow | undefined,
): boolean {
  const scope = reach.sharedScopeOf(effectiveValue(row), row?.sharing);
  return scope === "all" || (row?.subject != null && isInRecordScope(scope, row.subject));
}
