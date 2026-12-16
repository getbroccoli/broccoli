import { filterChipValueText, type FilterChip, type FilterField } from "@getbroccoli/web-sdk/ui";

import { filterBarText } from "@/features/employees";
import { t } from "@/i18n";

export type SearchEmptyField = {
  name: string;
  label: string;
  kind: FilterField["kind"];
  options?: readonly { id: string; label: string }[];
};

export type SearchEmptyInput = {
  labelPlural: string;
  viewName?: string;
  query: string;
  filters: readonly FilterChip[];
  fields: readonly SearchEmptyField[];
  personLabel?: (id: string) => string | undefined;
  /** Whether Search all removes an applied filter; defaults to whether there are named filters. */
  canSearchAll?: boolean;
};

export type SearchEmptyState = {
  title: string;
  detail?: string;
  searchAll?: string;
  clearSearch: string;
};

/** The copy and actions of a searched list with no matching rows. */
export function searchEmptyStateOf({
  labelPlural,
  viewName,
  query,
  filters,
  fields,
  personLabel,
  canSearchAll,
}: SearchEmptyInput): SearchEmptyState {
  const records = labelPlural.toLowerCase();
  const title = viewName
    ? t("processes.list.searchEmptyInView", { records, view: viewName, query })
    : t("processes.list.searchEmpty", { records, query });
  const clearSearch = t("processes.list.clearSearch");
  if (filters.length === 0) {
    return canSearchAll
      ? { title, searchAll: t("processes.list.searchAll", { records }), clearSearch }
      : { title, clearSearch };
  }
  const text = filterBarText();
  const descriptions = filters.map((chip) =>
    filterChipTextOf(
      chip,
      fields.find(({ name }) => name === chip.field),
      text,
      personLabel,
    ),
  );
  const searchAll = (canSearchAll ?? true) ? t("processes.list.searchAll", { records }) : undefined;
  return {
    title,
    detail: t("processes.list.searchEmptyFilters", { filters: descriptions.join(" and ") }),
    ...(searchAll !== undefined && { searchAll }),
    clearSearch,
  };
}

function filterChipTextOf(
  chip: FilterChip,
  field: SearchEmptyField | undefined,
  text: ReturnType<typeof filterBarText>,
  personLabel?: (id: string) => string | undefined,
): string {
  if (!field) return chip.field;
  const label = field.label;
  const operator = text.operator(field, chip.operator);
  switch (chip.operator) {
    case "isMe":
    case "isEmpty":
    case "isNotEmpty":
      return `${label} ${operator}`;
    default:
      return `${label} ${operator} ${filterChipValueText(field, chip.operator, chip.value, text, personLabel)}`;
  }
}
