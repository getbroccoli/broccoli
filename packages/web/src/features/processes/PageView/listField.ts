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
      return calendarDate.test(value) ? formatCalendarDate(value) : value;
    case "BOOLEAN":
      return value === "true" ? t("processes.list.yes") : t("processes.list.no");
    default:
      return value;
  }
}

/**
 * A calendar date in the API's `YYYY-MM-DD` form. History also holds the text a DATE field held
 * before its kind changed, such as "TBD", which a date format cannot show.
 */
const calendarDate = /^\d{4}-\d{2}-\d{2}$/;
