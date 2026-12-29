import type { FieldDescription } from "@getbroccoli/sdk/records";

import type { CustomField } from "./customField";

/** A served custom field as screens see it: filterable, and sortable unless it holds a person. */
export function descriptionOfField(field: CustomField): FieldDescription {
  return {
    name: field.id,
    label: field.label,
    kind: field.type,
    ...(field.type === "choice" && {
      options: field.options.map(({ id, label, active }) => ({ id, label, active })),
    }),
    filterable: true,
    // A person's value is an employee id, which no reader knows the order of.
    sortable: field.type !== "person",
    ...(field.shownWhen && { shownWhen: field.shownWhen }),
  };
}
