import { invalidInput, parseUuid } from "@getbroccoli/sdk";
import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import { type MoneyJson, moneyJson, parseMoney } from "@getbroccoli/sdk/money";
import type { FieldDescription, RecordCondition, RecordListArgs } from "@getbroccoli/sdk/records";

/** A filter on one field as a client sends it; exactly one operator, or `fromJson` and `toJson` together. */
export interface RecordFieldFilterInput {
  field: string;
  equalsJson?: unknown;
  inJson?: readonly unknown[] | null;
  notInJson?: readonly unknown[] | null;
  isEmpty?: boolean | null;
  fromJson?: unknown;
  toJson?: unknown;
  contains?: string | null;
  isMe?: boolean | null;
}

/** A list's filters, title and word search and order as a client sends them. */
export interface RecordListInput {
  filter?: readonly RecordFieldFilterInput[] | null;
  titleContains?: string | null;
  search?: string | null;
  order?: { field: string; direction: "ASC" | "DESC" } | null;
}

/** The caller's own employee, for `isMe`, and how a link field's target type reads a record id. */
export interface RecordListParsing {
  employeeId: string | null;
  canonicalId: (recordType: string, id: string) => string | null;
}

/** The most field names one record port read takes, counted before repeats are dropped. */
export const MAX_RECORD_PORT_FIELDS = 100;

/** The most filters one list takes. */
const MAX_FILTERS = 20;

/** The most values one `inJson` takes. */
export const MAX_RECORD_PORT_FILTER_VALUES = 100;

/** The longest text a filter, title search or word search takes, as a text field holds at most. */
const MAX_TEXT_LENGTH = 1000;

/** The most whitespace-separated words one list search takes. */
const MAX_SEARCH_WORDS = 10;

/** Refuses oversized filter lists before callers look up field metadata. */
export function assertRecordFilterCount(filter: readonly RecordFieldFilterInput[]): void {
  if (filter.length > MAX_FILTERS) throw invalidInput([{ field: "filter", code: "too_many" }]);
}

/**
 * The filters, title and word search and order checked against the port's fields, values in their
 * kind's stored form, `isMe` as the caller's employee. Refuses, naming the field, a filter on a
 * field not marked filterable, an order on one not marked sortable, and an operator or value the
 * field's kind does not take, or a word search over 10 words, 1000 characters or malformed text;
 * more than 20 filters before checking any.
 */
export function parseRecordListArgs(
  fields: readonly FieldDescription[],
  { filter, titleContains, search, order }: RecordListInput,
  parsing: RecordListParsing,
): Pick<RecordListArgs, "filter" | "titleContains" | "search" | "order"> {
  assertRecordFilterCount(filter ?? []);
  // One error per refused field, however many filters name it.
  const errors = new Map<string, string>();
  const conditions = (filter ?? []).flatMap((input) => {
    const field = fields.find(({ name }) => name === input.field);
    if (!field?.filterable) {
      errors.set(`filter.${input.field}`, "not_filterable");
      return [];
    }
    const condition = conditionOf(field, input, parsing);
    if (!condition) errors.set(`filter.${input.field}`, "invalid");
    return condition ? [condition] : [];
  });
  if (titleContains && !isSearchableText(titleContains)) {
    errors.set("titleContains", "invalid");
  }
  const trimmedSearch = search?.trim();
  const searchText = trimmedSearch && isValidSearch(trimmedSearch) ? trimmedSearch : undefined;
  if (trimmedSearch && !searchText) errors.set("search", "invalid");
  if (order && !fields.some(({ name, sortable }) => name === order.field && sortable)) {
    errors.set(`order.${order.field}`, "not_sortable");
  }
  if (errors.size > 0) throw invalidInput([...errors].map(([field, code]) => ({ field, code })));
  return {
    filter: conditions,
    titleContains: titleContains ?? undefined,
    search: searchText,
    order: order ?? undefined,
  };
}

/** The filter's one condition with its values parsed, or null when the field's kind refuses it. */
function conditionOf(
  field: FieldDescription,
  { field: name, ...operators }: RecordFieldFilterInput,
  parsing: RecordListParsing,
): RecordCondition | null {
  const present = Object.entries(operators).filter(
    ([, value]) => value !== null && value !== undefined,
  );
  const keys = present.map(([key]) => key).sort();
  const isRange = keys.every((key) => key === "fromJson" || key === "toJson");
  if (keys.length === 0 || (keys.length > 1 && !isRange)) return null;
  const parse = (value: unknown) => storedValue(field, value, parsing);
  if (isRange) return rangeCondition(field, name, operators, parsing);
  switch (keys[0]) {
    case "equalsJson": {
      const equals = parse(operators.equalsJson);
      return equals === undefined ? null : { field: name, equals };
    }
    case "inJson":
    case "notInJson": {
      const inputs = operators[keys[0]]!;
      if (inputs.length > MAX_RECORD_PORT_FILTER_VALUES) return null;
      const values = inputs.map(parse);
      if (values.includes(undefined)) return null;
      if (
        field.kind === "money" &&
        new Set((values as MoneyJson[]).map(({ currency }) => currency)).size > 1
      ) {
        return null;
      }
      return keys[0] === "inJson" ? { field: name, in: values } : { field: name, notIn: values };
    }
    case "isEmpty":
      return { field: name, isEmpty: operators.isEmpty! };
    case "contains":
      return field.kind === "text" && isSearchableText(operators.contains!)
        ? { field: name, contains: operators.contains! }
        : null;
    case "isMe":
      if (field.kind !== "person" || !operators.isMe) return null;
      return { field: name, in: parsing.employeeId ? [parsing.employeeId] : [] };
    default:
      return null;
  }
}

/** A number, date or money range's condition, or null when its bounds are malformed or cross currencies. */
function rangeCondition(
  field: FieldDescription,
  name: string,
  operators: { fromJson?: unknown; toJson?: unknown },
  parsing: RecordListParsing,
): RecordCondition | null {
  if (field.kind !== "number" && field.kind !== "date" && field.kind !== "money") return null;
  // A number or date field's stored value is a number or a `YYYY-MM-DD` string; money's is MoneyJson.
  type Bound = number | string | { minor: string; currency: string } | null;
  const bound = (value: unknown): Bound | undefined =>
    value === null || value === undefined
      ? null
      : (storedValue(field, value, parsing) as Bound | undefined);
  const [from, to] = [bound(operators.fromJson), bound(operators.toJson)];
  if (from === undefined || to === undefined) return null;
  if (field.kind === "money") {
    const bounds = [from, to].filter(
      (value): value is { minor: string; currency: string } =>
        typeof value === "object" && value !== null,
    );
    if (new Set(bounds.map(({ currency }) => currency)).size > 1) return null;
  }
  return { field: name, from, to };
}

/** The value in the field's stored form, or undefined when its kind refuses it. */
function storedValue(
  field: FieldDescription,
  value: unknown,
  { canonicalId }: RecordListParsing,
): unknown {
  switch (field.kind) {
    case "text":
      return typeof value === "string" && isSearchableText(value) ? value : undefined;
    case "number":
      return typeof value === "number" && Number.isFinite(value) ? value : undefined;
    case "money": {
      const money = parseMoney(value);
      return money ? moneyJson(money) : undefined;
    }
    case "date": {
      const date = typeof value === "string" ? parseCalendarDate(value) : undefined;
      // Postgres has no year 0.
      return date && date >= "0001" ? date : undefined;
    }
    case "boolean":
      return typeof value === "boolean" ? value : undefined;
    case "choice":
      return field.options?.some(({ id }) => id === value) ? value : undefined;
    case "person":
    case "labels":
      return typeof value === "string" ? (parseUuid(value) ?? undefined) : undefined;
    case "link":
      return typeof value === "string" ? (canonicalId(field.to!, value) ?? undefined) : undefined;
  }
}

/**
 * Text a filter may compare: at most 1000 characters, well-formed, as the database driver would
 * replace a lone surrogate, and without the NUL Postgres text cannot hold.
 */
function isSearchableText(text: string): boolean {
  return text.length <= MAX_TEXT_LENGTH && text.isWellFormed() && !text.includes("\0");
}

/** Whether a trimmed word search fits the text and word limits and is well formed. */
function isValidSearch(text: string): boolean {
  return isSearchableText(text) && text.split(/\s+/u).length <= MAX_SEARCH_WORDS;
}
