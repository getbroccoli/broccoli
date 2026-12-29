import { type MessageKey, t } from "../../../copy";
import type { FilterField, FilterOperator } from "../../../filters";
import type { FilterBarText } from "./FilterBar";

/** The filter bar's own phrases. Dates say "on or after" rather than "at least". */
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
    operator: (field, operator) => t(operatorKeyOf(field, operator)),
    from: t("filters.from"),
    to: t("filters.to"),
    yes: t("filters.yes"),
    no: t("filters.no"),
  };
}

function operatorKeyOf({ kind }: Pick<FilterField, "kind">, operator: FilterOperator): MessageKey {
  if (kind === "date" && operator === "atLeast") return "filters.onOrAfter";
  if (kind === "date" && operator === "atMost") return "filters.onOrBefore";
  return `filters.${operator}`;
}
