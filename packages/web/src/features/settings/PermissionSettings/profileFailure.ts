import { t, type MessageKey } from "@/i18n";

/** The message for a refused or failed profile save: the server's conflict, a field error, else generic. */
export function profileFailure(
  error: {
    __typename: string;
    message?: string;
    fields?: readonly { field: string; code: string }[];
  } | null,
  failure: unknown,
  label: string,
): string | null {
  if (!error) return failure ? t("settings.permissions.failed") : null;
  if (error.__typename === "ConflictError") {
    return error.message ?? t("settings.permissions.stale");
  }
  const field = error.fields?.[0];
  const message = field && FIELD_MESSAGES[`${field.field}:${field.code}`];
  return message ? t(message, { name: label.trim() }) : t("settings.permissions.failed");
}

const FIELD_MESSAGES: Partial<Record<string, MessageKey>> = {
  "label:required": "settings.permissions.nameRequired",
  "label:taken": "settings.permissions.nameTaken",
};
