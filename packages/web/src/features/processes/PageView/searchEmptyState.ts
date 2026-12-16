import { formatCalendarDate } from "@getbroccoli/web-sdk/format";
import type { FilterChip, FilterField } from "@getbroccoli/web-sdk/ui";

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
    case "isAnyOf":
    case "notAnyOf": {
      const values = Array.isArray(chip.value) ? chip.value : [];
      const shown = values.map((value) => listValueText(value, field, text, personLabel));
      return `${label} ${operator} ${shown.join(", ")}`;
    }
    case "between": {
      const bounds = Array.isArray(chip.value) ? chip.value : [];
      const from = scalarTextOf(bounds[0], field, text) || text.select;
      const to = scalarTextOf(bounds[1], field, text) || text.select;
      return `${label} ${operator} ${from} – ${to}`;
    }
    default:
      return `${label} ${operator} ${scalarTextOf(chip.value, field, text)}`;
  }
}

function listValueText(
  value: unknown,
  field: SearchEmptyField,
  text: ReturnType<typeof filterBarText>,
  personLabel?: (id: string) => string | undefined,
): string {
  const id = String(value);
  return (
    field.options?.find((option) => option.id === id)?.label ??
    (field.kind === "person" ? personLabel?.(id) : undefined) ??
    text.unavailable
  );
}

function scalarTextOf(
  value: unknown,
  field: SearchEmptyField,
  text: ReturnType<typeof filterBarText>,
): string {
  if (field.kind === "date" && typeof value === "string") {
    return formatCalendarDate(value) ?? value;
  }
  if (field.kind === "boolean" && typeof value === "boolean") {
    return value ? text.yes : text.no;
  }
  if (typeof value === "string" || typeof value === "number") return String(value);
  return "";
}
