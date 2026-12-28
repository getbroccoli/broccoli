import { invalidInput, parseUuid } from "@getbroccoli/sdk";
import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import type { Employee, Employees } from "@getbroccoli/sdk/employees";
import type {
  FieldChange,
  FieldDescription,
  FieldKind,
  RecordType,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { z } from "zod";

import { registrationOf } from "../domain";
import {
  moneyHistoryLabel,
  normalizeMoneyField,
  sameMoneyField,
  storedMoneyField,
} from "./moneyFieldValue";

/** A saved field's value before and after, with the description its kind and labels come from. */
export interface FieldValueChange {
  description: FieldDescription;
  oldValue: unknown;
  newValue: unknown;
}

/** The names a history line keeps for person and link fields, and the people behind them. */
export interface FieldLabels {
  people: ReadonlyMap<string, Employee>;
  links: ReadonlyMap<string, string>;
}

/** A field description a save can write: date-time fields are read-only. */
export type WritableFieldDescription = Omit<FieldDescription, "kind"> & {
  kind: Exclude<FieldKind, "datetime">;
};

/** What a value's people and links are read with: the caller, their transaction and the registry. */
export interface FieldValueReader {
  ctx: SecurityContext;
  tx: Tx;
  registry: RecordTypeRegistry;
  employees: Employees;
}

/** The field as a save or create sees it, or undefined for a read-only date-time field. */
export function writableDescriptionOf(
  field: FieldDescription | undefined,
): WritableFieldDescription | undefined {
  if (!field || field.kind === "datetime") return undefined;
  return { ...field, kind: field.kind };
}

/** Validates a value by the field's kind, returning it as its column stores it. */
export async function normalizeFieldValue(
  reader: FieldValueReader,
  field: WritableFieldDescription,
  value: unknown,
): Promise<unknown> {
  if (value === null) {
    // A flag is never blank: it stores false, so a save must not clear it.
    if (field.kind === "boolean") throw refuse(field, "invalid");
    if (field.required) throw refuse(field, "required");
    return field.kind === "people" ? [] : null;
  }
  switch (field.kind) {
    case "labels":
      throw refuse(field, "invalid");
    case "text":
      return normalizeText(field, value);
    case "markdown":
      return normalizeMarkdown(field, value);
    case "choice":
      if (typeof value !== "string" || !field.options?.some(({ id }) => id === value)) {
        throw refuse(field, "invalid_value");
      }
      return value;
    case "date":
      if (typeof value !== "string" || parseCalendarDate(value) !== value) {
        throw refuse(field, "invalid_value");
      }
      return value;
    case "number":
      if (typeof value !== "number" || !Number.isFinite(value)) throw refuse(field, "invalid");
      return value;
    case "money":
      return normalizeMoneyField(field, value);
    case "boolean":
      if (typeof value !== "boolean") throw refuse(field, "invalid");
      return value;
    case "person":
      return normalizePerson(reader, field, value);
    case "people":
      return normalizePeople(reader, field, value);
    case "link":
      return normalizeLink(reader, field, value);
  }
}

/** A Markdown field's text, or null when it is blank and the field is optional. */
function normalizeMarkdown(field: FieldDescription, value: unknown): string | null {
  if (typeof value !== "string") throw refuse(field, "invalid");
  if (value.trim() !== "") return value;
  if (field.required) throw refuse(field, "required");
  return null;
}

/** A text field's trimmed value, or null when it is blank and the field is optional. */
function normalizeText(field: FieldDescription, value: unknown): string | null {
  if (typeof value !== "string") throw refuse(field, "invalid");
  const text = value.trim();
  if (text === "") {
    if (field.required) throw refuse(field, "required");
    return null;
  }
  return text;
}

/** A person's id the caller may read, as its stored lowercase form. */
async function normalizePerson(
  reader: FieldValueReader,
  field: FieldDescription,
  value: unknown,
): Promise<string> {
  if (typeof value !== "string") throw refuse(field, "invalid");
  const id = parseUuid(value);
  if (!id || !(await readablePeople(reader, [id])).has(id)) throw refuse(field, "not_found");
  return id;
}

/** Each of several people's ids, distinct and readable, in the order sent. */
async function normalizePeople(
  reader: FieldValueReader,
  field: FieldDescription,
  value: unknown,
): Promise<string[]> {
  if (!Array.isArray(value)) throw refuse(field, "invalid");
  const ids = [
    ...new Set(value.flatMap((id) => (typeof id === "string" ? (parseUuid(id) ?? []) : []))),
  ];
  if (ids.length !== value.length) throw refuse(field, "not_found");
  if (ids.length > 0 && (await readablePeople(reader, ids)).size !== ids.length) {
    throw refuse(field, "not_found");
  }
  return ids;
}

/** The people among these the caller may read; Broccoli itself also finds one its `tx` added. */
function readablePeople({ ctx, tx, employees }: FieldValueReader, ids: readonly string[]) {
  return ctx.isSystem ? employees.trusted(tx).read(ids) : employees.read(ctx, ids);
}

/** A linked record's id the caller may read, as the linked type's canonical id. */
async function normalizeLink(
  { ctx, tx, registry }: FieldValueReader,
  field: FieldDescription,
  value: unknown,
): Promise<string> {
  if (typeof value !== "string" || !field.to) throw refuse(field, "invalid");
  const target = registrationOf(registry, field.to as RecordType);
  const id = target?.canonicalId(value) ?? null;
  const port = target?.port;
  if (!id || !port || !(await port.read(ctx, [id], tx)).has(id)) throw refuse(field, "not_found");
  return id;
}

function refuse(field: FieldDescription, code: string): Error {
  return invalidInput([{ field: field.name, code }]);
}

/** A stored date-time's instant, or undefined when the value is no ISO 8601 instant. */
export function parseInstant(value: unknown): Date | undefined {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value;
  if (typeof value !== "string" || !instantText.safeParse(value).success) return undefined;
  return new Date(value);
}

/** The value a column holds, in the field's kind's stored form. */
export function storedFieldValue(kind: FieldKind, value: unknown): unknown {
  switch (kind) {
    case "number":
      return numberValue(value);
    case "money":
      return storedMoneyField(value);
    case "date":
      return dateValue(value);
    case "datetime": {
      const instant = parseInstant(value);
      if (!instant) return null;
      return typeof value === "string" ? value : instant.toISOString();
    }
    case "boolean":
      return typeof value === "boolean" ? value : null;
    case "people":
      return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
    default:
      return typeof value === "string" ? value : null;
  }
}

function numberValue(value: unknown): number | null {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
  return null;
}

/** An ISO 8601 instant with a time zone, at or after year 1: Postgres has no year 0. */
const instantText = z.iso.datetime({ offset: true }).refine((value) => value >= "0001");

function dateValue(value: unknown): string | null {
  if (typeof value === "string") return parseCalendarDate(value) ?? value;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return null;
}

/** Whether two values of the field's kind are the same, so a save writes nothing. */
export function sameFieldValue(kind: FieldKind, before: unknown, after: unknown): boolean {
  if (kind === "money") return sameMoneyField(before, after);
  if (kind === "people") {
    const left = Array.isArray(before) ? before : [];
    const right = Array.isArray(after) ? after : [];
    return left.length === right.length && left.every((id, index) => id === right[index]);
  }
  return Object.is(before, after);
}

/** The labels a history line keeps for the person, choice and link fields among these changes. */
export async function labelsOf(
  reader: FieldValueReader,
  changed: readonly FieldValueChange[],
): Promise<FieldLabels> {
  return {
    people: await peopleLabels(reader, changed),
    links: await linkLabels(reader, changed),
  };
}

/** The employees these changes name, by id, read past the caller's scope so a label outlives removal. */
async function peopleLabels(
  { tx, employees }: FieldValueReader,
  changed: readonly FieldValueChange[],
): Promise<ReadonlyMap<string, Employee>> {
  const ids = new Set<string>();
  for (const { description, oldValue, newValue } of changed) {
    if (description.kind !== "person") continue;
    for (const value of [oldValue, newValue]) {
      if (typeof value === "string") ids.add(value);
    }
  }
  return ids.size > 0 ? employees.trusted(tx).read([...ids]) : new Map();
}

/** The titles these changes name, by `<record type>:<id>`, as the caller may read them. */
async function linkLabels(
  { ctx, tx, registry }: FieldValueReader,
  changed: readonly FieldValueChange[],
): Promise<ReadonlyMap<string, string>> {
  const links = new Map<string, string>();
  for (const { description, oldValue, newValue } of changed) {
    if (description.kind !== "link" || !description.to) continue;
    const target = registrationOf(registry, description.to as RecordType);
    if (!target?.port) continue;
    const ids = [oldValue, newValue].filter(
      (value): value is string =>
        typeof value === "string" && !links.has(`${description.to}:${value}`),
    );
    if (ids.length === 0) continue;
    try {
      for (const [id, record] of await target.port.read(ctx, [...new Set(ids)], tx)) {
        links.set(`${description.to}:${id}`, record.title);
      }
    } catch {
      // A link the caller may no longer read keeps no label; the history reader hides it too.
    }
  }
  return links;
}

/** One history change of a saved field, with the labels person, choice and link fields keep. */
export function historyChangeOf(
  field: FieldDescription,
  oldValue: unknown,
  newValue: unknown,
  labels: FieldLabels,
): FieldChange {
  return {
    field: field.name,
    oldValue: historyText(oldValue),
    newValue: historyText(newValue),
    ...labelsOfChange(field, oldValue, newValue, labels),
  };
}

function labelsOfChange(
  field: FieldDescription,
  oldValue: unknown,
  newValue: unknown,
  labels: FieldLabels,
): Pick<FieldChange, "oldLabel" | "newLabel"> {
  if (field.kind === "money") {
    return { oldLabel: moneyHistoryLabel(oldValue), newLabel: moneyHistoryLabel(newValue) };
  }
  if (field.kind === "choice") {
    const label = (value: unknown) => field.options?.find(({ id }) => id === value)?.label ?? null;
    return { oldLabel: label(oldValue), newLabel: label(newValue) };
  }
  if (field.kind === "person") {
    const name = (value: unknown) => {
      const person = typeof value === "string" ? labels.people.get(value) : undefined;
      return person ? `${person.firstName} ${person.lastName}` : null;
    };
    return { oldLabel: name(oldValue), newLabel: name(newValue) };
  }
  if (field.kind === "link" && field.to) {
    const title = (value: unknown) =>
      typeof value === "string" ? (labels.links.get(`${field.to}:${value}`) ?? null) : null;
    return { oldLabel: title(oldValue), newLabel: title(newValue) };
  }
  return {};
}

/** A field's value as history keeps it: null when empty, else its stored form as text. */
function historyText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value.map((item) => historyText(item)).join(", ");
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return value.toString();
  }
  return JSON.stringify(value) ?? null;
}
