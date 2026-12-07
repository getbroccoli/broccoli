import type { MessageKey } from "@/i18n";

/** The message for a refused or failed profile save: by the field error's code, a conflict, else generic. */
export function profileFailure(
  error: { __typename: string; fields?: readonly { field: string; code: string }[] } | null,
  failure: unknown,
): MessageKey | null {
  if (!error) return failure ? "settings.permissions.failed" : null;
  if (error.__typename === "ConflictError") return "settings.permissions.conflict";
  const field = error.fields?.[0];
  return (field && FIELD_MESSAGES[`${field.field}:${field.code}`]) || "settings.permissions.failed";
}

const FIELD_MESSAGES: Partial<Record<string, MessageKey>> = {
  "label:required": "settings.permissions.nameRequired",
  "label:taken": "settings.permissions.nameTaken",
};
