import type { MessageKey } from "@/i18n";

/** The message for a refused or failed department save: by the field error's code, else generic. */
export function saveFailure(
  error: { __typename: string; fields?: readonly { field: string; code: string }[] } | null,
  failure: unknown,
): MessageKey | null {
  if (!error) return failure ? "settings.departments.failed" : null;
  const field = error.fields?.[0];
  return (field && FIELD_MESSAGES[`${field.field}:${field.code}`]) || "settings.departments.failed";
}

const FIELD_MESSAGES: Partial<Record<string, MessageKey>> = {
  "name:required": "settings.departments.nameRequired",
  "name:too_long": "settings.departments.nameTooLong",
  "name:taken": "settings.departments.nameTaken",
};
