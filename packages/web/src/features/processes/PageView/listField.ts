import { calendarDayOf, formatCalendarDate, utcDay } from "@getbroccoli/web-sdk/format";

import type { RecordListTypeQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

/** A field of a record type as a list shows it. */
export type ListField = RecordListTypeQuery["recordTypes"][number]["fields"][number];

/** A record type as the record port describes it to a page. */
export type ListRecordType = RecordListTypeQuery["recordTypes"][number];

/**
 * A list and history both format a value through it, so a value reads the same in both: a choice's
 * label, a date as DD/MM/YYYY, yes or no. Stored text that is not a day, or a boolean that is not
 * true or false, shows as it is.
 */
export function textValueOf(field: ListField, value: string): string {
  switch (field.kind) {
    case "CHOICE":
      return field.options.find((option) => option.id === value)?.label ?? value;
    case "DATE":
      return isCalendarDay(value) ? (formatCalendarDate(value) ?? value) : value;
    case "BOOLEAN": {
      if (value === "true") return t("processes.list.yes");
      if (value === "false") return t("processes.list.no");
      return value;
    }
    default:
      return value;
  }
}

/**
 * A calendar date in the API's `YYYY-MM-DD` form. History also holds the text a DATE field held
 * before its kind changed, such as "TBD", which a date format cannot show.
 */
const calendarDate = /^\d{4}-\d{2}-\d{2}$/;

/** Whether `value` is a `YYYY-MM-DD` day that exists, so not "2026-02-30". */
function isCalendarDay(value: string): boolean {
  return calendarDate.test(value) && calendarDayOf(utcDay(value), "UTC") === value;
}
