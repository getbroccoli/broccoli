import { t, type MessageKey } from "@/i18n";

/** A refused save as the payload returns it: field errors, or a message such as a conflict. */
export type CustomFieldSaveError = {
  __typename: string;
  message?: string;
  fields?: readonly { field: string; code: string }[];
};

type Params = { label: string; record: string };

/** The message under the Label input; null when the refusal is not about the label. */
export function labelErrorMessage(
  error: CustomFieldSaveError | null,
  params: Params,
): string | null {
  return refusedMessage(error, "label", params);
}

/** The message under the options list; null when the refusal is not about the options. */
export function optionsErrorMessage(
  error: CustomFieldSaveError | null,
  params: Params,
): string | null {
  return refusedMessage(error, "options", params);
}

/** The server's own words for a refusal that names no field, such as a field whose values keep it sensitive. */
export function conflictMessage(error: CustomFieldSaveError | null): string | null {
  return error?.__typename === "ConflictError" ? (error.message ?? null) : null;
}

/**
 * Why a profile step the drawer ticks sends nothing: an active profile on an active field has
 * Edit rows wider than the rows that view it; a deactivated profile or an inactive field keeps
 * the message that names both.
 */
export function unsentProfileMessage(
  profile: { label: string; active: boolean },
  fieldActive: boolean,
): string {
  if (!profile.active || !fieldActive) {
    return t("settings.customFields.sensitiveInactiveStep", { profile: profile.label });
  }
  return t("settings.customFields.sensitiveEditNeedsView", { profile: profile.label });
}

/**
 * The footer's message: the record's field limit, a conflict, or a failure with no field named.
 * A refusal shown under its own field stays there.
 */
export function footerErrorMessage(
  error: CustomFieldSaveError | null,
  failure: unknown,
  params: Params,
): string | null {
  if (!error) return failure ? t("settings.customFields.failed") : null;
  const conflict = conflictMessage(error);
  if (conflict) return conflict;
  const refused = error.fields?.[0];
  if (!refused) return t("settings.customFields.failed");
  if (refused.field === "label" || refused.field === "options") return null;
  return messageOf(refused, params);
}

function refusedMessage(
  error: CustomFieldSaveError | null,
  field: string,
  params: Params,
): string | null {
  const refused = error?.fields?.find((one) => one.field === field);
  return refused ? messageOf(refused, params) : null;
}

function messageOf(refused: { field: string; code: string }, params: Params): string {
  return t(
    FIELD_MESSAGES[`${refused.field}:${refused.code}`] ?? "settings.customFields.failed",
    params,
  );
}

const FIELD_MESSAGES: Partial<Record<string, MessageKey>> = {
  "label:required": "settings.customFields.labelRequired",
  "label:too_long": "settings.customFields.labelTooLong",
  "label:invalid": "settings.customFields.labelInvalid",
  "label:taken": "settings.customFields.labelTaken",
  "options:taken": "settings.customFields.options.taken",
  "options:required": "settings.customFields.options.required",
  "options:too_many": "settings.customFields.options.tooMany",
  "options:too_long": "settings.customFields.options.tooLong",
  "options:invalid": "settings.customFields.options.invalid",
  "options:removed": "settings.customFields.options.removed",
  "recordType:too_many": "settings.customFields.recordTooMany",
  "shownWhen:invalid": "settings.customFields.shown.invalid",
  "shownWhen:in_use": "settings.customFields.shown.inUse",
};
