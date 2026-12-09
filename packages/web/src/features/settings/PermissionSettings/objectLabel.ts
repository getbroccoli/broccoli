import { t } from "@/i18n";

/** What the editor calls an object: Profiles for people, Processes for process runs, else its id in title case with spaces. */
export function objectLabel(object: string): string {
  if (object === "employee") return t("settings.permissions.object.employee");
  if (object === "process_run") return t("settings.permissions.object.process_run");
  return object
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
