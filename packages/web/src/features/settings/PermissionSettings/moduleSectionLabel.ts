import { t } from "@/i18n";
import { wordsOfId } from "@/lib/sentenceCase";

/** What the editor calls a module's Allowed section: People for the built-in employees, else the id in words. */
export function moduleSectionLabel(module: string): string {
  if (module === "employees") return t("settings.permissions.section.employees");
  return wordsOfId(module);
}
