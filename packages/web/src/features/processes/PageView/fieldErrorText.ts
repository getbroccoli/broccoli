import { t } from "@/i18n";

/** What to do about a field the page action refused, by the refusal's code and the field's value. */
export function fieldErrorText(code: string, field: { choice: boolean; value: unknown }): string {
  if (isEmpty(field.value)) {
    return t(field.choice ? "processes.form.error.chooseOne" : "processes.form.error.fillIn");
  }
  if (code === "invalid_value") return t("processes.form.error.notAnOption");
  return t("processes.form.error.checkValue");
}

/** Whether a field holds no value: nothing, a blank text or an empty list. */
function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === "string") return value.trim() === "";
  return Array.isArray(value) && value.length === 0;
}
