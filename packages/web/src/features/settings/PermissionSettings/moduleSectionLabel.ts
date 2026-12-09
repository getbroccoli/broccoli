import { t } from "@/i18n";

/** What the editor calls a module's Allowed section: People for the built-in employees, else the id in words. */
export function moduleSectionLabel(module: string): string {
  if (module === "employees") return t("settings.permissions.section.employees");
  const words = module.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
