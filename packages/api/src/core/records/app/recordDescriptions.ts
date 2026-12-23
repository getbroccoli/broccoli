import { ApplicationError } from "@getbroccoli/sdk";
import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import { moneyText, parseMoney } from "@getbroccoli/sdk/money";
import type { Employee, Employees } from "@getbroccoli/sdk/employees";
import type {
  ApprovalDetail,
  FieldDescription,
  RecordPort,
  RecordType,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { registrationOf } from "../domain";
import { parseInstant } from "./recordFieldValue";
import { portSourceOf, readPortRows, type RecordRow } from "./recordPortService";

/** The most characters one description holds, so a task panel stays one bounded read. */
const MAX_DESCRIPTION_LENGTH = 2_000;

/** How many of its own fields core's description shows beside the title. */
const DESCRIBED_FIELD_COUNT = 4;

/** Markdown's own characters, so an interpolated value reads as the plain text it is. */
const MARKDOWN_SPECIALS = /[\\`*_{}[\]()<>#+\-.!|~:&/]/;

/** A run of line breaks or one Unicode character, so the budget never cuts a character in half. */
const MARKDOWN_TEXT_PART = /[\r\n]+|./gsu;

/**
 * Markdown describing each of a record type's records the caller may read, by canonical id, each at
 * most 2,000 characters; a type without a port, and a record it does not find, read as absent. The
 * type's own `describe` answers first, and core describes a record it leaves out.
 */
export async function describeRecords(
  ctx: SecurityContext,
  registry: RecordTypeRegistry,
  employees: Employees,
  recordType: RecordType,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const source = portSourceOf(registry, recordType);
  if (!source) return new Map();
  const rows = await readPortRows(
    ctx,
    source,
    ids,
    source.port.fields.map(({ name }) => name),
  );
  if (rows.length === 0) return new Map();
  const described = await ownDescriptions(ctx, source.port, rows);
  const fallback = await fieldDescriptions(ctx, registry, employees, source.port, rows, described);
  return new Map(
    rows.flatMap(({ id }) => {
      const own = described.get(id);
      const text = own ? own.slice(0, MAX_DESCRIPTION_LENGTH) : fallback.get(id);
      return text ? [[id, text] as const] : [];
    }),
  );
}

/** Markdown listing these details as plain text, at most 2,000 characters. */
export function describeDetails(details: readonly ApprovalDetail[]): string {
  let text = "";
  for (const { label, value } of details) {
    const start = `${text ? "\n" : ""}- ${escapeMarkdownText(label, MAX_DESCRIPTION_LENGTH)}: `;
    const remaining = MAX_DESCRIPTION_LENGTH - text.length - start.length;
    if (remaining < 2) break;
    text += `${start}${escapeMarkdownText(value, remaining)}`;
  }
  return text;
}

/** What the type's own `describe` says about these rows, by id, leaving out an id it does not answer. */
async function ownDescriptions(
  ctx: SecurityContext,
  port: RecordPort,
  rows: readonly RecordRow[],
): Promise<Map<string, string>> {
  if (!port.describe) return new Map();
  const found = await port.describe(
    ctx,
    rows.map(({ id }) => id),
  );
  return new Map(
    rows.flatMap(({ id }) => {
      const text = found.get(id);
      return text && text.trim() !== "" ? [[id, text] as const] : [];
    }),
  );
}

/** Core's own description of each row the type's `describe` did not answer, by id. */
async function fieldDescriptions(
  ctx: SecurityContext,
  registry: RecordTypeRegistry,
  employees: Employees,
  port: RecordPort,
  rows: readonly RecordRow[],
  described: ReadonlyMap<string, string>,
): Promise<Map<string, string>> {
  const undescribed = rows.filter(({ id }) => !described.has(id));
  if (undescribed.length === 0) return new Map();
  const fields = port.fields
    .filter(({ name }) => name !== port.title)
    .slice(0, DESCRIBED_FIELD_COUNT);
  const people = await readablePeople(ctx, employees, fields, undescribed);
  const links = await readableLinks(ctx, registry, fields, undescribed);
  return new Map(
    undescribed.flatMap((row) => {
      const title = row.title.trim();
      let text = title ? `**${escapeMarkdownText(title, MAX_DESCRIPTION_LENGTH - 4)}**` : "";
      let separator = text ? "\n\n" : "";
      for (const field of fields) {
        const remaining = MAX_DESCRIPTION_LENGTH - text.length - separator.length - 4;
        if (remaining < 2) break;
        const value = displayValue(field, row.values[field.name], people, links);
        if (!value) continue;
        const label = escapeMarkdownText(field.label, remaining - 1);
        const detail = escapeMarkdownText(value, remaining - label.length);
        if (!detail) continue;
        text += `${separator}- ${label}: ${detail}`;
        separator = "\n";
      }
      return text ? [[row.id, text] as const] : [];
    }),
  );
}

/** A value as Markdown shows it literally: no emphasis, link, autolink or line break of its own. */
function escapeMarkdownText(text: string, limit: number): string {
  let escaped = "";
  for (const [part] of text.matchAll(MARKDOWN_TEXT_PART)) {
    const char = part.startsWith("\r") || part.startsWith("\n") ? " " : part;
    const literal = MARKDOWN_SPECIALS.test(char) ? `\\${char}` : char;
    if (escaped.length + literal.length > limit) break;
    escaped += literal;
  }
  return escaped;
}

/** The names of the people these rows name, by id, as the caller may read them. */
async function readablePeople(
  ctx: SecurityContext,
  employees: Employees,
  fields: readonly FieldDescription[],
  rows: readonly RecordRow[],
): Promise<ReadonlyMap<string, string>> {
  const ids = new Set(
    rows.flatMap((row) =>
      fields.flatMap((field) => {
        const value = row.values[field.name];
        if (field.kind === "person") return typeof value === "string" ? [value] : [];
        return field.kind === "people" ? idsIn(value) : [];
      }),
    ),
  );
  if (ids.size === 0) return new Map();
  const found = await employees.read(ctx, [...ids]);
  return new Map([...found].map(([id, employee]) => [id, nameOf(employee)]));
}

/** The titles of the records these rows link to, by `<record type>:<id>`, one checked read per type. */
async function readableLinks(
  ctx: SecurityContext,
  registry: RecordTypeRegistry,
  fields: readonly FieldDescription[],
  rows: readonly RecordRow[],
): Promise<ReadonlyMap<string, string>> {
  const wanted = new Map<RecordType, Set<string>>();
  for (const { name, kind, to } of fields) {
    if (kind !== "link" || !to) continue;
    const recordType = to as RecordType;
    const target = registrationOf(registry, recordType);
    for (const row of rows) {
      const value = row.values[name];
      const id = typeof value === "string" ? target?.canonicalId(value) : null;
      if (!id) continue;
      const ids = wanted.get(recordType) ?? new Set<string>();
      ids.add(id);
      wanted.set(recordType, ids);
    }
  }
  const titles = new Map<string, string>();
  for (const [recordType, ids] of wanted) {
    const source = portSourceOf(registry, recordType);
    if (!source) continue;
    try {
      for (const { id, title } of await readPortRows(ctx, source, [...ids], [])) {
        titles.set(`${recordType}:${id}`, title);
      }
    } catch (error) {
      if (!(error instanceof ApplicationError && error.code === "FORBIDDEN")) throw error;
    }
  }
  return titles;
}

/**
 * One field's value as the description shows it, or null when it is empty, not what the field stores
 * or beyond the caller's reach.
 */
function displayValue(
  field: FieldDescription,
  value: unknown,
  people: ReadonlyMap<string, string>,
  links: ReadonlyMap<string, string>,
): string | null {
  switch (field.kind) {
    case "choice":
      return field.options?.find(({ id }) => id === value)?.label ?? null;
    case "date":
      return typeof value === "string" ? formatDay(value) : null;
    case "datetime": {
      const instant = parseInstant(value);
      return instant ? MOMENT.format(instant) : null;
    }
    case "person":
      return typeof value === "string" ? (people.get(value) ?? null) : null;
    case "people": {
      const names = idsIn(value).flatMap((id) => people.get(id) ?? []);
      return names.length > 0 ? names.join(", ") : null;
    }
    case "link":
      return typeof value === "string" && field.to
        ? (links.get(`${field.to}:${value}`) ?? null)
        : null;
    case "boolean":
      return typeof value === "boolean" ? (value ? "Yes" : "No") : null;
    case "number":
      return typeof value === "number" ? formatNumber(field, value) : null;
    case "money": {
      const money = parseMoney(value);
      return money ? moneyText(money) : null;
    }
    default:
      return typeof value === "string" && value.trim() !== "" ? value : null;
  }
}

/** The ids a `people` value holds, leaving out anything else the module gave back. */
function idsIn(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
}

function nameOf(employee: Employee): string {
  return `${employee.firstName} ${employee.lastName}`;
}

/** A number as the description shows it: plain, or as money when the field names a currency. */
function formatNumber(field: FieldDescription, value: number): string {
  const options: Intl.NumberFormatOptions = field.currency
    ? { style: "currency", currency: field.currency }
    : {};
  return new Intl.NumberFormat("en-GB", options).format(value);
}

/** A calendar day as a description shows it, such as "10 Dec 2026". */
const DAY = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function formatDay(value: string): string | null {
  const date = parseCalendarDate(value);
  return date ? DAY.format(new Date(`${date}T00:00:00Z`)) : null;
}

/** An instant as a description shows it in London, such as "15 Dec 2026, 14:32". */
const MOMENT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/London",
});
