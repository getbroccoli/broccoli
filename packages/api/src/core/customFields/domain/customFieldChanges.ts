import type { CustomFieldValue, CustomFieldValues } from "@broccoli/sdk/customFields";
import type { Employee } from "@broccoli/sdk/employees";
import type { FieldChange } from "@broccoli/sdk/records";

import type { CustomField } from "./customField";
import { historyText, optionLabel } from "./customFieldValue";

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
      field: field.id,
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
