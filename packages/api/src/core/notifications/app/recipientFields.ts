import type { Tx } from "@getbroccoli/sdk/db";
import type { RecordProcessCapabilities } from "@getbroccoli/sdk/records";

/**
 * One step or page action queues every job in its transaction, so this bounds that transaction
 * and its mail burst.
 */
export const MAX_NOTIFY_RECIPIENTS = 200;

/** A record's employee field or person-list field, as a notify step and a page action name it. */
export type PersonField =
  { kind: "record_employee"; field: string } | { kind: "record_employees"; field: string };

/** Whether this record type lists the field and can read it. */
export function personFieldRegistered(
  capabilities: RecordProcessCapabilities | undefined,
  recipient: PersonField,
): boolean {
  if (recipient.kind === "record_employee") {
    return (
      !!capabilities?.readEmployees && !!capabilities.employeeFields?.includes(recipient.field)
    );
  }
  return (
    !!capabilities?.readEmployeeLists &&
    !!capabilities.employeeListFields?.includes(recipient.field)
  );
}

/** The people that field names now, distinct for a list; null when a single field is empty. */
export async function readRecordPeople(
  tx: Tx,
  recordId: string,
  recipient: PersonField,
  capabilities: RecordProcessCapabilities | undefined,
): Promise<(string | null)[]> {
  if (recipient.kind === "record_employee") {
    const employees = await capabilities?.readEmployees?.(tx, recordId, [recipient.field]);
    return [employees?.[recipient.field] ?? null];
  }
  const lists = await capabilities?.readEmployeeLists?.(tx, recordId, [recipient.field]);
  return [...new Set(lists?.[recipient.field] ?? [])];
}
