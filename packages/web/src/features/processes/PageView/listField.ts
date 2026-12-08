import { formatCalendarDate } from "@broccoli/web-sdk/format";

import type { RecordListTypeQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

/** A field of a record type as a list shows it. */
export type ListField = RecordListTypeQuery["recordTypes"][number]["fields"][number];

/**
 * A field's value as text by its kind: a choice's label, a date as DD/MM/YYYY, yes or no. A list
 * and history both format values with it, so a value reads the same in both.
 */
export function textValueOf(field: ListField, value: string): string | null {
  switch (field.kind) {
    case "CHOICE":
      return field.options.find((option) => option.id === value)?.label ?? value;
    case "DATE":
      return formatCalendarDate(value);
    case "BOOLEAN":
      return value === "true" ? t("processes.list.yes") : t("processes.list.no");
    default:
      return value;
  }
}
