import {
  calendarDayOf,
  dayMonthYear,
  formatMoney,
  formatNumber,
  utcDay,
  weekdayDay,
} from "@getbroccoli/web-sdk/format";
import { CREATED_BY_FIELD, SETTINGS_FIELDS } from "@getbroccoli/web-sdk/pages";
import { z } from "zod";

import type { RecordListTypeQuery } from "@/__generated__/graphql";
import { personName } from "@/features/employees";
import { t } from "@/i18n";

import { moneyTextOf } from "./moneyValue";

/** A field of a record type as a list shows it. */
export type ListField = RecordListTypeQuery["recordTypes"][number]["fields"][number];

/** A record type as the record port describes it to a page. */
export type ListRecordType = RecordListTypeQuery["recordTypes"][number];

/**
 * `createdBy` as a page shows it when the record type does not describe a field of that name: who
 * created the record, as its history names them; never sorted, filtered or edited.
 */
export const CREATED_BY: ListField = {
  name: CREATED_BY_FIELD,
  label: t("processes.createdBy"),
  kind: "TEXT",
  filterable: false,
  sortable: false,
  searchable: false,
  groupable: false,
  formula: null,
  to: null,
  required: false,
  default: null,
  currency: null,
  anyCurrency: false,
  shownWhen: null,
  pastTone: null,
  options: [],
};

/** The fields a page may name on the record type: its own, and `createdBy` unless it describes one. */
export function fieldsOf(type: ListRecordType | undefined): ListField[] {
  if (!type) return [];
  const own = type.fields.some(({ name }) => name === CREATED_BY_FIELD);
  return own ? type.fields : [...type.fields, CREATED_BY];
}

/** The field names a page asks for, each once, with `custom.*` as the fields admins added in Settings. */
export function namedFieldsOf(
  asked: readonly string[],
  fields: readonly { name: string }[],
  hidden: readonly string[] = [],
): string[] {
  const added = fields.flatMap(({ name }) => (name.startsWith("custom.") ? [name] : []));
  const named = new Set(asked.flatMap((name) => (name === SETTINGS_FIELDS ? added : [name])));
  return [...named].filter((name) => !hidden.includes(name));
}

/**
 * A value in a list or history, by its field's kind: a choice's label, a date as "Fri 11 Dec" this
 * year and "11 Dec 2025" otherwise, a number with grouping, a money field with its currency, yes or
 * no. Stored text that is not a day or number, or a boolean that is not true or false, shows as it is.
 */
export function textValueOf(field: ListField, value: string, today = ""): string {
  switch (field.kind) {
    case "CHOICE":
      return field.options.find((option) => option.id === value)?.label ?? value;
    case "DATE":
      return isCalendarDay(value) ? dateTextOf(value, today) : value;
    case "NUMBER":
      return numberTextOf(field, value);
    case "MONEY":
      return moneyDisplayTextOf(value);
    case "BOOLEAN": {
      if (value === "true") return t("processes.list.yes");
      if (value === "false") return t("processes.list.no");
      return value;
    }
    default:
      return value;
  }
}

/** Red when a date field marks past dates and this calendar day is before today; otherwise plain. */
export function dateToneOf(
  pastTone: string | null | undefined,
  value: string,
  today: string,
): "NEGATIVE" | null {
  if (pastTone !== "NEGATIVE" || !isCalendarDay(value) || value >= today) return null;
  return "NEGATIVE";
}

/** Money stored as its formatted text or as MoneyJson text, as history or a chip sends it. */
function moneyDisplayTextOf(value: string): string {
  if (!value.startsWith("{")) return value;
  try {
    return moneyTextOf(JSON.parse(value)) ?? value;
  } catch {
    return value;
  }
}

/** A stored date-time's instant, or null when the text is no ISO 8601 instant. */
export function instantOf(value: string): Date | null {
  return instantText.safeParse(value).success ? new Date(value) : null;
}

/** A stored date-time's local date label and exact time, or null when the text is no instant. */
export function dateTimeOf(value: string, today: string): { date: string; exact: string } | null {
  const instant = instantOf(value);
  return instant
    ? { date: dateTextOf(calendarDayOf(instant), today), exact: DATE_TIME_FORMAT.format(instant) }
    : null;
}

/** Today's date in the viewer's time zone. */
export function viewerToday(): string {
  const now = new Date();
  const key = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  if (viewerDay?.key !== key) viewerDay = { key, day: calendarDayOf(now) };
  return viewerDay.day;
}

let viewerDay: { key: string; day: string } | undefined;

/** "15 Dec 2026, 14:32" for an instant in the viewer's time zone, or the stored text as it is. */
export function dateTimeTextOf(value: string): string {
  const instant = instantOf(value);
  return instant ? DATE_TIME_FORMAT.format(instant) : value;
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

/** An ISO 8601 instant with a time zone, at or after year 1. */
const instantText = z.iso.datetime({ offset: true }).refine((value) => value >= "0001");

/** An instant as the viewer's time zone shows it, such as "15 Dec 2026, 14:32". */
const DATE_TIME_FORMAT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** Whether `value` is a `YYYY-MM-DD` day that exists, so not "2026-02-30". */
function isCalendarDay(value: string): boolean {
  return calendarDate.test(value) && calendarDayOf(utcDay(value), "UTC") === value;
}

/** The kinds of field a list cell changes in place; text, numbers, Markdown and date-times stay read-only. */
export const CELL_EDIT_KINDS: ReadonlySet<ListField["kind"]> = new Set([
  "CHOICE",
  "PERSON",
  "PEOPLE",
  "DATE",
  "BOOLEAN",
]);

/** A person's name as a form field shows it, or how it reads while unknown. */
export function formPersonName(
  person: Parameters<typeof personName>[0] | undefined,
  loading: boolean,
) {
  if (person) return personName(person);
  return t(loading ? "processes.form.nameLoading" : "processes.form.nameUnknown");
}
