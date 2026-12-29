import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import { moneyAmountText, parseMoney } from "@getbroccoli/sdk/money";
import type { FieldDescription, HistoryAuthor } from "@getbroccoli/sdk/records";

import { idsOf } from "./fieldValues";
import { MAX_RECORD_PORT_FIELDS } from "./recordListArgs";

/** The most records one export holds, refusing a bigger list rather than truncating it. */
export const EXPORT_MAX_ROWS = 10_000;

/** The sentence a refused over-cap export answers with. */
export const EXPORT_TOO_MANY_ROWS_MESSAGE =
  "This export has more than 10,000 rows. Narrow the filters and try again.";

/** The name of the export column for who created a record, beside the port's own fields. */
export const RECORD_EXPORT_CREATED_BY = "createdBy";

/** The most field names one export request takes, the created-by column included. */
const MAX_EXPORT_FIELDS = MAX_RECORD_PORT_FIELDS + 1;

/** One CSV column of an export: a port field, a money currency column, or the created-by column. */
export interface RecordExportColumn {
  /** The port field's name, or `createdBy`. */
  name: string;
  /** The CSV header label. */
  label: string;
  /** The field description; null for the created-by column. */
  field: FieldDescription | null;
  /** True for the currency column beside a money field. */
  currency: boolean;
}

/** The names each export cell is looked up by, each holding only what the caller may read. */
export interface RecordExportLookups {
  people: ReadonlyMap<string, string>;
  labels: ReadonlyMap<string, string>;
  links: ReadonlyMap<string, string>;
  creators: ReadonlyMap<string, HistoryAuthor>;
  creatorEmployees: ReadonlyMap<string, string>;
  users: ReadonlyMap<string, { name: string; email: string }>;
}

/** A record refused because the export would hold more rows than the cap allows. */
export class ExportTooManyRowsError extends ApplicationError {
  constructor() {
    super("CONFLICT", EXPORT_TOO_MANY_ROWS_MESSAGE);
    this.name = "ExportTooManyRowsError";
  }
}

/** Why an export was refused, as the browser and the logs name it. */
export type RecordExportRefusal =
  | "too_many_rows"
  | "invalid_input"
  | "unauthenticated"
  | "forbidden"
  /** The format cannot make this file; the error's message says why. */
  | "blocked"
  | "not_found";

/** The refusal code an export failure answers as, or null when it is an unexpected failure. */
export function recordExportRefusalOf(error: unknown): RecordExportRefusal | null {
  if (error instanceof ExportTooManyRowsError) return "too_many_rows";
  if (!(error instanceof ApplicationError)) return null;
  switch (error.code) {
    case "INVALID_INPUT":
      return "invalid_input";
    case "FORBIDDEN":
      return "forbidden";
    case "UNAUTHENTICATED":
      return "unauthenticated";
    case "CONFLICT":
      return "blocked";
    case "NOT_FOUND":
      return "not_found";
    default:
      return null;
  }
}

/**
 * The export's file name for a record type's plural label: lowercase ASCII words joined by `-`,
 * `records.csv` when the label holds no ASCII letter or digit.
 */
export function exportFileNameOf(labelPlural: string): string {
  const slug = labelPlural
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "records"}.csv`;
}

/**
 * The fields an export shows in order, repeats dropped: every port field then the created-by column
 * when none was asked for; refuses an empty, oversized or unknown request naming `fields`.
 */
export function recordExportFieldNamesOf(
  fields: readonly FieldDescription[],
  requested: readonly string[] | null | undefined,
): string[] {
  if (requested == null) {
    const names = fields.map(({ name }) => name);
    return names.includes(RECORD_EXPORT_CREATED_BY) ? names : [...names, RECORD_EXPORT_CREATED_BY];
  }
  if (requested.length === 0) throw invalidFields("invalid");
  if (requested.length > MAX_EXPORT_FIELDS) throw invalidFields("too_many");
  const known = new Set([...fields.map(({ name }) => name), RECORD_EXPORT_CREATED_BY]);
  if (requested.some((name) => !known.has(name))) throw invalidFields("invalid");
  return [...new Set(requested)];
}

/** The CSV columns for these field names, in order, a money field adding its currency column. */
export function recordExportColumnsOf(
  fields: readonly FieldDescription[],
  names: readonly string[],
): RecordExportColumn[] {
  return names.flatMap((name) => columnsOfName(fields, name));
}

/** One cell string per column, a money field giving its amount then its currency code. */
export function recordExportCellsOf(
  record: { id: string; values: Readonly<Record<string, unknown>> },
  columns: readonly RecordExportColumn[],
  lookups: RecordExportLookups,
): string[] {
  return columns.map((column) => cellOf(record, column, lookups));
}

function invalidFields(code: string): Error {
  return invalidInput([{ field: "fields", code }]);
}

function columnsOfName(fields: readonly FieldDescription[], name: string): RecordExportColumn[] {
  const field = fields.find((candidate) => candidate.name === name);
  if (!field) return [{ name, label: "Created by", field: null, currency: false }];
  if (!hasCurrencyColumn(field)) {
    return [{ name, label: field.label, field, currency: false }];
  }
  return [
    { name, label: field.label, field, currency: false },
    { name, label: `${field.label} currency`, field, currency: true },
  ];
}

function hasCurrencyColumn(field: FieldDescription): boolean {
  return field.kind === "money" || (field.kind === "number" && field.currency !== undefined);
}

function cellOf(
  record: { id: string; values: Readonly<Record<string, unknown>> },
  column: RecordExportColumn,
  lookups: RecordExportLookups,
): string {
  if (column.field === null) return creatorTextOf(record.id, lookups);
  const value = record.values[column.name] ?? null;
  if (value === null) return "";
  if (column.currency) return currencyTextOf(column.field, value);
  return valueTextOf(column.field, value, lookups);
}

function currencyTextOf(field: FieldDescription, value: unknown): string {
  return field.kind === "money" ? (parseMoney(value)?.currency ?? "") : (field.currency ?? "");
}

function valueTextOf(
  field: FieldDescription,
  value: unknown,
  lookups: RecordExportLookups,
): string {
  switch (field.kind) {
    case "text":
    case "markdown":
    case "number":
    case "date":
    case "datetime":
      return String(value);
    case "money": {
      const money = parseMoney(value);
      return money ? moneyAmountText(money) : "";
    }
    case "boolean":
      return value === true ? "Yes" : value === false ? "No" : "";
    case "choice":
      return typeof value === "string"
        ? (field.options?.find(({ id }) => id === value)?.label ?? value)
        : "";
    case "person":
      return typeof value === "string" ? (lookups.people.get(value) ?? "") : "";
    case "people":
      return joinsOf(idsOf(value), lookups.people);
    case "labels":
      return joinsOf(idsOf(value), lookups.labels);
    case "link":
      return typeof value === "string" && field.to
        ? (lookups.links.get(`${field.to}:${value}`) ?? "")
        : "";
  }
}

function joinsOf(ids: readonly string[], names: ReadonlyMap<string, string>): string {
  return ids
    .flatMap((id) => {
      const name = names.get(id);
      return name ? [name] : [];
    })
    .join("; ");
}

const FIXED_CREATOR_NAMES: Record<
  Exclude<HistoryAuthor["kind"], "SIGNED_IN_USER" | "CONNECTED_AGENT">,
  string
> = {
  BROCCOLI_ITSELF: "Broccoli",
  SETUP_HOLDER: "Setup holder",
  EXTERNAL_AGENT: "External agent",
  PUBLIC_VISITOR: "Public visitor",
};

function creatorTextOf(recordId: string, lookups: RecordExportLookups): string {
  const author = lookups.creators.get(recordId);
  if (!author) return "";
  if (author.kind === "SIGNED_IN_USER") return userCreatorTextOf(author.id, lookups);
  if (author.kind === "CONNECTED_AGENT") {
    return `${userCreatorTextOf(author.id, lookups)} through their agent`;
  }
  return FIXED_CREATOR_NAMES[author.kind] ?? "";
}

function userCreatorTextOf(userId: string | null, lookups: RecordExportLookups): string {
  if (!userId) return "Someone";
  const employee = lookups.creatorEmployees.get(userId);
  if (employee) return employee;
  const user = lookups.users.get(userId);
  return user?.name.trim() || user?.email || "Someone";
}
