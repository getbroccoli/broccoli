import type { RecordPort } from "@getbroccoli/sdk/records";

/**
 * Why a record's field cannot decide when something shows: no values, a field that is no choice or
 * link (only those hold one id as text), or an option its choice does not offer. Null when it can,
 * or when the port lacks the field, which the caller refuses with its own words.
 */
export function stateFieldProblem(
  port: RecordPort,
  { field, values }: { field: string; values: readonly string[] },
): string | null {
  const described = port.fields.find(({ name }) => name === field);
  if (!described) return null;
  if (values.length === 0) return `shown while field ${field} holds no values`;
  if (described.kind !== "choice" && described.kind !== "link") {
    return `shown by field ${field}, which is no choice or link`;
  }
  const offered = described.options?.map(({ id }) => id);
  const unknown = offered && values.find((value) => !offered.includes(value));
  return unknown ? `shown while field ${field} holds ${unknown}, which it does not offer` : null;
}
