import { t } from "@/i18n";

import type { PageFieldError } from "./pageCall";

/**
 * What to do about a field the page action refused: the action's own message when it gives one, by
 * the refusal's code and the field's value otherwise.
 */
export function fieldErrorText(
  error: PageFieldError,
  field: { choice: boolean; value: unknown },
): string {
  const message = error.message?.trim();
  if (message) return message;
  if (isEmpty(field.value)) {
    return t(field.choice ? "processes.form.error.chooseOne" : "processes.form.error.fillIn");
  }
  if (error.code === "invalid_value") return t("processes.form.error.notAnOption");
  return t("processes.form.error.checkValue");
}

/** Whether a field holds no value: nothing, a blank text or an empty list. */
function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === "string") return value.trim() === "";
  return Array.isArray(value) && value.length === 0;
}
