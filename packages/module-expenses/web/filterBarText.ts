import type { FilterBarText, FilterOperator } from "@getbroccoli/web-sdk/ui";

import { t } from "./i18n";
import type { expensesEn } from "./i18n/en";

type CopyKey = keyof typeof expensesEn;

const PHRASES = {
  filter: "filters.add",
  search: "filters.search",
  properties: "filters.properties",
  values: "filters.values",
  noMatches: "filters.noMatches",
  select: "filters.select",
  clear: "filters.clear",
  unavailable: "filters.unavailable",
  notApplied: "filters.notApplied",
  from: "filters.from",
  to: "filters.to",
  yes: "filters.yes",
  no: "filters.no",
} as const satisfies Record<string, CopyKey>;

/** The filter bar's phrases. Dates say "on or after" rather than "at least". */
export function filterBarText(): FilterBarText {
  const text = Object.fromEntries(
    Object.entries(PHRASES).map(([name, key]) => [name, t(key)]),
  ) as Record<keyof typeof PHRASES, string>;
  return {
    ...text,
    remove: (field) => t("filters.remove", { field }),
    operator: (field, operator) => operatorLabel(field.kind, operator),
  };
}

function operatorLabel(kind: string, operator: FilterOperator): string {
  if (kind === "date" && operator === "atLeast") return t("filters.onOrAfter");
  if (kind === "date" && operator === "atMost") return t("filters.onOrBefore");
  switch (operator) {
    case "contains":
      return t("filters.contains");
    case "is":
      return t("filters.is");
    case "isAnyOf":
      return t("filters.isAnyOf");
    case "notAnyOf":
      return t("filters.notAnyOf");
    case "isMe":
      return t("filters.isMe");
    case "atLeast":
      return t("filters.atLeast");
    case "atMost":
      return t("filters.atMost");
    case "between":
      return t("filters.between");
    case "isEmpty":
      return t("filters.isEmpty");
    case "isNotEmpty":
      return t("filters.isNotEmpty");
  }
}
