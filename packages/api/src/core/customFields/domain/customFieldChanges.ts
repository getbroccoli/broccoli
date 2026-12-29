import type { FieldError } from "@getbroccoli/sdk";
import type { CustomFieldValue, CustomFieldValues } from "@getbroccoli/sdk/customFields";
import type { Employee } from "@getbroccoli/sdk/employees";
import type { FieldChange } from "@getbroccoli/sdk/records";

import { type CustomField, historyField } from "./customField";
import { historyText, optionLabel, parseCustomFieldValue } from "./customFieldValue";

/** The person fields' ids among these values, the employees their labels and checks need. */
export function personIds(
  fields: ReadonlyMap<string, CustomField>,
  valueSets: readonly Readonly<Record<string, CustomFieldValue | null>>[],
): string[] {
  const people = [...fields.values()].filter(({ type }) => type === "person");
  return [
    ...new Set(
      valueSets.flatMap((values) =>
        people.flatMap(({ id }) => (typeof values[id] === "string" ? [values[id]] : [])),
      ),
    ),
  ];
}

/** The stored values with the sent ones set, an emptied field's key removed. */
export function withSent(
  current: CustomFieldValues,
  sent: ReadonlyMap<string, CustomFieldValue | null>,
): CustomFieldValues {
  const values: Record<string, CustomFieldValue> = { ...current };
  for (const [fieldId, value] of sent) {
    if (value === null) delete values[fieldId];
    else values[fieldId] = value;
  }
  return values;
}

/** The history change of each sent field whose value changed, in position order. */
export function changesOf(
  fields: ReadonlyMap<string, CustomField>,
  sent: ReadonlyMap<string, CustomFieldValue | null>,
  before: CustomFieldValues,
  after: CustomFieldValues,
  people: ReadonlyMap<string, Employee>,
): FieldChange[] {
  return [...fields.values()]
    .filter(({ id }) => sent.has(id) && before[id] !== after[id])
    .map((field) => ({
      field: historyField(field.id),
      oldValue: historyText(before[field.id]),
      newValue: historyText(after[field.id]),
      ...labelsOf(field, before[field.id] ?? null, after[field.id] ?? null, people),
    }));
}

/** A choice's option labels and a person's names, so the line reads after either changes; none for other types. */
function labelsOf(
  field: CustomField,
  before: CustomFieldValue | null,
  after: CustomFieldValue | null,
  people: ReadonlyMap<string, Employee>,
): Pick<FieldChange, "oldLabel" | "newLabel"> {
  if (field.type === "choice") {
    return { oldLabel: optionLabel(field, before), newLabel: optionLabel(field, after) };
  }
  if (field.type !== "person") return {};
  const nameOf = (id: CustomFieldValue | null) => {
    const person = people.get(id as string);
    return person ? `${person.firstName} ${person.lastName}` : null;
  };
  return { oldLabel: nameOf(before), newLabel: nameOf(after) };
}

/** The values sent by field, each parsed against its field, and why each refused one is. */
export function parseSent(
  fields: ReadonlyMap<string, CustomField>,
  sent: readonly { fieldId: string; valueJson?: unknown }[],
): { values: Map<string, CustomFieldValue | null>; errors: FieldError[] } {
  const values = new Map<string, CustomFieldValue | null>();
  const errors = new Map<string, FieldError>();
  // Keyed by field, so a long list of refused fields costs one lookup each.
  const refuse = (field: string, code: string, message?: string) => {
    if (!errors.has(field)) errors.set(field, { field, code, message });
  };
  for (const { fieldId, valueJson } of sent) {
    const field = fields.get(fieldId);
    if (!field) {
      refuse(fieldId, "unknown");
    } else if (values.has(fieldId)) {
      refuse(fieldId, "invalid");
    } else if (valueJson !== undefined) {
      const parsed = parseCustomFieldValue(field, valueJson);
      if ("code" in parsed) refuse(fieldId, parsed.code, parsed.message);
      else values.set(fieldId, parsed.value);
    }
  }
  return { values, errors: [...errors.values()] };
}

/** The history fields of the sensitive fields sent with a value that the changes do not change. */
export function unchangedSensitive(
  fields: ReadonlyMap<string, CustomField>,
  sent: ReadonlyMap<string, unknown>,
  changes: readonly FieldChange[],
): string[] {
  return [...sent.keys()]
    .filter((id) => fields.get(id)!.sensitive)
    .map(historyField)
    .filter((field) => !changes.some((change) => change.field === field));
}

/** The person fields sent naming nobody among these employees. */
export function missingPeople(
  fields: ReadonlyMap<string, CustomField>,
  values: ReadonlyMap<string, CustomFieldValue | null>,
  people: ReadonlyMap<string, Employee>,
): FieldError[] {
  return [...values].flatMap(([fieldId, value]) =>
    fields.get(fieldId)!.type === "person" && value !== null && !people.has(value as string)
      ? [{ field: fieldId, code: "not_found" }]
      : [],
  );
}
