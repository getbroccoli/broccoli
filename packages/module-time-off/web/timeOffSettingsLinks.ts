import { t } from "./i18n";

/** The operation time off's settings page, its menu entry and its side of terms need. */
export const MANAGE_SETTINGS = "timeOff.MANAGE_SETTINGS";

/** The company settings behind time off that someone holding these operations may open. */
export function timeOffSettingsLinks(
  operations: readonly string[],
): { to: "/settings/time-off" | "/settings/terms"; label: string }[] {
  const managesTerms =
    operations.includes("MANAGE_WORKSPACE") || operations.includes("employees.MANAGE_TERMS");
  return [
    ...(operations.includes(MANAGE_SETTINGS)
      ? [{ to: "/settings/time-off" as const, label: t("timeOff.settings.types") }]
      : []),
    ...(managesTerms
      ? [{ to: "/settings/terms" as const, label: t("timeOff.settings.terms") }]
      : []),
  ];
}
