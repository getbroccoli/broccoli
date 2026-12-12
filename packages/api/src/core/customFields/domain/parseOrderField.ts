import { invalidInput } from "@getbroccoli/sdk";

import type { CustomField } from "./customField";

/** The field the list sorts by; refuses one the caller can't sort by, or none. */
export function parseOrderField(
  readable: readonly CustomField[],
  fieldId: string | null | undefined,
): CustomField {
  const field = readable.find(({ id }) => id === fieldId);
  if (!field) throw invalidInput([{ field: "orderBy.customFieldId", code: "not_found" }]);
  return field;
}
