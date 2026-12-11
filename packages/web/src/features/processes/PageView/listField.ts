import {
  calendarDayOf,
  dayMonthYear,
  formatMoney,
  formatNumber,
  utcDay,
  weekdayDay,
} from "@getbroccoli/web-sdk/format";

import type { RecordListTypeQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

/** A field of a record type as a list shows it. */
export type ListField = RecordListTypeQuery["recordTypes"][number]["fields"][number];

/** A record type as the record port describes it to a page. */
export type ListRecordType = RecordListTypeQuery["recordTypes"][number];

/**
 * A list and history both format a value through it, so a value reads the same in both: a choice's
 * label, a date as "Fri 11 Dec" this year and "11 Dec 2025" otherwise, a number with grouping, a
 * money field with its currency, yes or no. Stored text that is not a day or a number, or a boolean
 * that is not true or false, shows as it is.
 */
export function textValueOf(field: ListField, value: string, today: string): string {
  switch (field.kind) {
    case "CHOICE":
      return field.options.find((option) => option.id === value)?.label ?? value;
    case "DATE":
      return isCalendarDay(value) ? dateTextOf(value, today) : value;
    case "NUMBER":
      return numberTextOf(field, value);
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
 * Whether a value shows: anything but nothing, a blank text or an empty list, so a value of 0 or
 * "No" shows as a value.
 */
export function hasValue(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim() !== "";
  return !Array.isArray(value) || value.length > 0;
}

/** "Fri 11 Dec" for a day of `today`'s year, "11 Dec 2025" for another's. */
function dateTextOf(value: string, today: string): string {
  return value.slice(0, 4) === today.slice(0, 4) ? weekdayDay(value) : dayMonthYear(value);
}

/** Money in its field's currency, a plain number with grouping; stored text that is no number as it is. */
function numberTextOf(field: ListField, value: string): string {
  const number = Number(value);
  if (value.trim() === "" || !Number.isFinite(number)) return value;
  return field.currency ? formatMoney(number, field.currency) : formatNumber(number);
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
