import type { FieldDescription } from "@getbroccoli/sdk/records";

type FieldValue = readonly [field: FieldDescription, value: unknown];

/** Every row's value of each of these fields, beside the field. */
export function fieldValuesOf(
  fields: readonly FieldDescription[],
  rows: readonly { values: Readonly<Record<string, unknown>> }[],
): FieldValue[] {
  return rows.flatMap(({ values }) => fields.map((field) => [field, values[field.name]] as const));
}

/** The people that person and people values name, each once. */
export function personIdsOf(values: readonly FieldValue[]): string[] {
  const ids = values.flatMap(([{ kind }, value]) => {
    if (kind === "person") return typeof value === "string" ? [value] : [];
    return kind === "people" ? idsOf(value) : [];
  });
  return [...new Set(ids)];
}

/** The ids a value of several holds, leaving out anything else the module gave back. */
export function idsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
}
