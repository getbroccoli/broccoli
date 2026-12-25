import { calendarDayOf, formatCalendarDate, formatMoney } from "@getbroccoli/web-sdk/format";
import { CREATED_BY_FIELD, SETTINGS_FIELDS } from "@getbroccoli/web-sdk/pages";
import { z } from "zod";

import type { RecordListTypeQuery } from "@/__generated__/graphql";
import { personName } from "@/features/employees";
import { dateText, isCalendarDay } from "@/features/records";
import { t } from "@/i18n";
import { dateTimeText } from "@/lib/dateTimeText";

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

/** The options a form offers: those still in use, and the one the record holds. */
export function offeredOptions(field: ListField, held?: string | null): ListField["options"] {
  return field.options.filter(({ id, active }) => active || id === held);
}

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
 * A value in a list or history, by its field's kind: a choice's label, a date as "11 Dec 2026",
 * a number with grouping, a money field with its currency, yes or
 * no. Stored text that is not a day or number, or a boolean that is not true or false, shows as it is.
 */
export function textValueOf(field: ListField, value: string): string {
  switch (field.kind) {
    case "CHOICE":
      return field.options.find((option) => option.id === value)?.label ?? value;
    case "DATE":
      return dateText(value);
    case "NUMBER":
      return numberText(value, field.currency);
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
export function dateTimeOf(value: string): { date: string; exact: string } | null {
  const instant = instantOf(value);
  return instant
    ? { date: formatCalendarDate(calendarDayOf(instant))!, exact: dateTimeText(value) }
    : null;
}

/** "15 Dec 2026, 14:32" for an instant in the viewer's time zone, or the stored text as it is. */
export function dateTimeTextOf(value: string): string {
  const instant = instantOf(value);
  return instant ? dateTimeText(value) : value;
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

/** A number with every decimal a person would type, without the noise of a computed one. */
const FULL_NUMBER = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 10 });

/** A stored number with grouping, in its field's currency when it has one; text that is no number as it is. */
function numberText(value: string, currency?: string | null): string {
  const number = Number(value);
  if (value.trim() === "" || !Number.isFinite(number)) return value;
  return currency ? formatMoney(number, currency) : FULL_NUMBER.format(number);
}

/** An ISO 8601 instant with a time zone, at or after year 1. */
const instantText = z.iso.datetime({ offset: true }).refine((value) => value >= "0001");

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
