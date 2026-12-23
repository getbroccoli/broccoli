import { t } from "@/i18n";

/** The name field's message for a refused category, by its error code; an unknown code reads generic. */
export function categoryNameMessage(code: string): string {
  if (code === "required") return t("settings.documents.nameRequired");
  if (code === "too_long") return t("settings.documents.nameTooLong");
  if (code === "invalid") return t("settings.documents.nameInvalid");
  if (code === "taken") return t("settings.documents.nameTaken");
  return t("settings.documents.saveFailed");
}
