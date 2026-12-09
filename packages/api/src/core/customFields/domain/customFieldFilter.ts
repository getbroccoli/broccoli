import { type FieldError, invalidInput } from "@getbroccoli/sdk";
import type { CustomFieldValue } from "@getbroccoli/sdk/customFields";

import type { CustomField } from "./customField";
import { parseCustomFieldValue } from "./customFieldValue";

/** The most custom field filters one list query takes. */
const MAX_FILTERS = 20;

/** A list filter on one custom field as a client sends it: exactly one of `equalsJson` and `isEmpty`. */
export interface CustomFieldFilterInput {
  fieldId: string;
  equalsJson?: unknown;
  isEmpty?: boolean | null;
}

/** A checked filter: the records holding exactly `equals`, or those with (`isEmpty` false) or without a value. */
export type CustomFieldCondition =
  { field: CustomField; equals: CustomFieldValue } | { field: CustomField; isEmpty: boolean };

/**
 * The filters checked against the fields the caller may filter by, `equalsJson` parsed into the
 * stored form; a choice may name an inactive option, which records still hold. Refuses, naming
 * each filter by its index in `filter.fields`, a field it can't use, no or two conditions and a
 * value the field's type refuses, and more than 20 filters before checking any.
 */
export function parseFilters(
  readable: readonly CustomField[],
  filters: readonly CustomFieldFilterInput[],
): CustomFieldCondition[] {
  if (filters.length > MAX_FILTERS) {
    throw invalidInput([{ field: "filter.fields", code: "out_of_range" }]);
  }
  const errors: FieldError[] = [];
  const conditions = filters.flatMap((filter, index): CustomFieldCondition[] => {
    const path = `filter.fields.${index}`;
    const field = readable.find(({ id }) => id === filter.fieldId);
    if (!field) {
      errors.push({ field: `${path}.fieldId`, code: "not_found" });
      return [];
    }
    const hasEquals = filter.equalsJson !== null && filter.equalsJson !== undefined;
    const hasIsEmpty = filter.isEmpty !== null && filter.isEmpty !== undefined;
    if (hasEquals === hasIsEmpty) {
      errors.push({ field: path, code: "invalid" });
      return [];
    }
    if (hasIsEmpty) return [{ field, isEmpty: filter.isEmpty! }];
    const parsed = parseCustomFieldValue(withEveryOptionHeld(field), filter.equalsJson);
    if ("code" in parsed) {
      errors.push({ field: `${path}.equalsJson`, code: parsed.code });
      return [];
    }
    return [{ field, equals: parsed.value! }];
  });
  if (errors.length > 0) throw invalidInput(errors);
  return conditions;
}

/** The field the list sorts by; refuses one the caller can't sort by, or none. */
export function parseOrderField(
  readable: readonly CustomField[],
  fieldId: string | null | undefined,
): CustomField {
  const field = readable.find(({ id }) => id === fieldId);
  if (!field) throw invalidInput([{ field: "orderBy.customFieldId", code: "not_found" }]);
  return field;
}

/** The field with its inactive options pickable, since a filter may look for a value people hold. */
function withEveryOptionHeld(field: CustomField): CustomField {
  return { ...field, options: field.options.map((option) => ({ ...option, active: true })) };
}
