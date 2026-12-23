import type { FilterBarText } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

/** The shared filter controls use the web app's copy. */
export function filterBarText(): FilterBarText {
  return {
    filter: t("filters.add"),
    search: t("filters.search"),
    properties: t("filters.properties"),
    values: t("filters.values"),
    noMatches: t("filters.noMatches"),
    select: t("filters.select"),
    clear: t("filters.clear"),
    unavailable: t("filters.unavailable"),
    notApplied: t("filters.notApplied"),
    remove: (field) => t("filters.remove", { field }),
    operator: (field, operator) => {
      if (field.kind === "date" && operator === "atLeast") return t("filters.onOrAfter");
      if (field.kind === "date" && operator === "atMost") return t("filters.onOrBefore");
      return t(`filters.${operator}`);
    },
    from: t("filters.from"),
    to: t("filters.to"),
    yes: t("filters.yes"),
    no: t("filters.no"),
  };
}
