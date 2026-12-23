import { z } from "zod";

import { formatCalendarDate } from "../../format";

export type FilterKind =
  "text" | "number" | "date" | "boolean" | "choice" | "person" | "labels" | "link";

export type FilterOperator =
  | "contains"
  | "is"
  | "isAnyOf"
  | "notAnyOf"
  | "isMe"
  | "atLeast"
  | "atMost"
  | "between"
  | "isEmpty"
  | "isNotEmpty";

/** A field the bar offers and, for a choice or labels field, its options. */
export interface FilterField {
  name: string;
  label: string;
  kind: FilterKind;
  options?: readonly FilterFieldOption[];
  /** For a link field, the record type it links to, which its picker searches. */
  to?: string | null;
}

/** One value a field offers or a chip holds. */
export interface FilterFieldOption {
  id: string;
  label: string;
  className?: string;
  /** The chip shows a placeholder bar; screen readers hear the label, such as "Loading…". */
  loading?: boolean;
}

/** One chip, including incomplete chips the bar can show before sending a condition. */
export interface FilterChip {
  field: string;
  operator: FilterOperator;
  value: unknown;
}

/** One condition in the server's RecordFieldFilter input. */
export interface FieldFilter {
  field: string;
  equalsJson?: unknown;
  inJson?: unknown[];
  notInJson?: unknown[];
  isEmpty?: boolean;
  fromJson?: unknown;
  toJson?: unknown;
  contains?: string;
  isMe?: true;
}

/** The operators for a kind, default first. */
export function operatorsOf(kind: FilterKind): readonly FilterOperator[] {
  return OPERATORS[kind];
}

/** A new chip on this field, with its kind's default operator and an empty value. */
export function newChip(field: FilterField): FilterChip {
  const operator = operatorsOf(field.kind)[0]!;
  return { field: field.name, operator, value: emptyValue(operator) };
}

/** Keeps the previous value when both operators take the same shape. */
export function withOperator(chip: FilterChip, operator: FilterOperator): FilterChip {
  return {
    ...chip,
    operator,
    value: SHAPES[chip.operator] === SHAPES[operator] ? chip.value : emptyValue(operator),
  };
}

/** The condition the chip sends, or null until its value is ready. */
export function fieldFilterOf({ field, operator, value }: FilterChip): FieldFilter | null {
  switch (operator) {
    case "contains":
      return typeof value === "string" && value !== "" ? { field, contains: value } : null;
    case "is":
      return value == null ? null : { field, equalsJson: value };
    case "isAnyOf":
      return Array.isArray(value) && value.length ? { field, inJson: value } : null;
    case "notAnyOf":
      return Array.isArray(value) && value.length ? { field, notInJson: value } : null;
    case "isMe":
      return { field, isMe: true };
    case "atLeast":
      return value == null ? null : { field, fromJson: value };
    case "atMost":
      return value == null ? null : { field, toJson: value };
    case "between": {
      if (!Array.isArray(value)) return null;
      const bounds: unknown[] = value;
      const [from, to] = bounds;
      if (from == null && to == null) return null;
      return { field, ...(from != null && { fromJson: from }), ...(to != null && { toJson: to }) };
    }
    case "isEmpty":
      return { field, isEmpty: true };
    case "isNotEmpty":
      return { field, isEmpty: false };
  }
}

/** The words a filter bar uses to show a chip's selected value. */
export type FilterValueText = {
  yes: string;
  no: string;
  select: string;
  unavailable: string;
};

/** A list value's label: its option, a person's name, or the unavailable label. */
export function filterOptionLabelOf(
  field: Pick<FilterField, "options">,
  id: string,
  unavailable: string,
  personLabel?: (id: string) => string | undefined,
): string {
  const option = field.options?.find((item) => item.id === id);
  return option?.label ?? personLabel?.(id) ?? unavailable;
}

/** A chip's displayed value, as its picker trigger and a searched empty state both show it. */
export function filterChipValueText(
  field: FilterField,
  operator: FilterOperator,
  value: unknown,
  text: FilterValueText,
  personLabel?: (id: string) => string | undefined,
): string {
  if (operator === "isAnyOf" || operator === "notAnyOf") {
    const values = Array.isArray(value) ? value : [];
    return values
      .filter((item): item is string => typeof item === "string")
      .map((id) => filterOptionLabelOf(field, id, text.unavailable, personLabel))
      .join(", ");
  }
  if (operator === "isMe" || operator === "isEmpty" || operator === "isNotEmpty") return "";
  if (operator === "between") {
    const bounds = Array.isArray(value) ? value : [];
    if (!bounds.some((bound) => bound != null)) return text.select;
    const from = scalarText(field.kind, bounds[0]) || text.select;
    const to = scalarText(field.kind, bounds[1]) || text.select;
    return `${from} – ${to}`;
  }
  if (field.kind === "boolean") {
    return value === true ? text.yes : value === false ? text.no : "";
  }
  return scalarText(field.kind, value);
}

function scalarText(kind: FilterKind, value: unknown): string {
  if (kind === "date" && typeof value === "string") return formatCalendarDate(value) ?? "";
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

/** Whether the bar offers this chip's field and operator, whatever its value. */
export function isOffered(chip: FilterChip, fields: readonly FilterField[]): boolean {
  const field = fields.find(({ name }) => name === chip.field);
  return Boolean(field) && operatorsOf(field!.kind).includes(chip.operator);
}

/** Whether the field, operator and values are still offered by the bar. */
export function isAvailable(chip: FilterChip, fields: readonly FilterField[]): boolean {
  const field = fields.find(({ name }) => name === chip.field);
  if (!field || !isOffered(chip, fields)) return false;
  if (!CHIP_VALUES[SHAPES[chip.operator]].safeParse(chip.value).success) return false;
  const values: unknown[] = Array.isArray(chip.value) ? chip.value : [chip.value];
  switch (field.kind) {
    case "choice":
    case "labels":
      return values.every(
        (value) => value === null || field.options?.some(({ id }) => id === value),
      );
    case "link":
      // A link's ids follow its record type's canonical form, which the server checks.
      return values.every(
        (value) =>
          value === null ||
          (typeof value === "string" &&
            value.length > 0 &&
            value.isWellFormed() &&
            !value.includes("\0")),
      );
    case "person":
      // A link's options are the titles its picker cached, so a chip holds its ids whatever the
      // cache knows: a title that went away only leaves the chip showing a fallback label.
      return values.every((value) => value === null || z.guid().safeParse(value).success);
    case "number":
      return values.every((value) => value === null || typeof value === "number");
    case "date":
      return values.every((value) => value === null || calendarDate.safeParse(value).success);
    case "boolean":
      return chip.value === null || typeof chip.value === "boolean";
    case "text":
      return true;
  }
}

const RANGE_OPERATORS = ["atLeast", "atMost", "between", "is", "isEmpty", "isNotEmpty"] as const;

const OPERATORS: Record<FilterKind, readonly FilterOperator[]> = {
  text: ["contains", "isEmpty", "isNotEmpty"],
  number: RANGE_OPERATORS,
  date: RANGE_OPERATORS,
  boolean: ["is"],
  choice: ["isAnyOf", "notAnyOf", "isEmpty", "isNotEmpty"],
  person: ["isAnyOf", "notAnyOf", "isMe", "isEmpty", "isNotEmpty"],
  labels: ["isAnyOf", "notAnyOf"],
  link: ["isAnyOf", "notAnyOf", "isEmpty", "isNotEmpty"],
};

const SHAPES = {
  contains: "text",
  is: "scalar",
  atLeast: "scalar",
  atMost: "scalar",
  between: "range",
  isAnyOf: "list",
  notAnyOf: "list",
  isEmpty: "none",
  isNotEmpty: "none",
  isMe: "none",
} as const;

function emptyValue(operator: FilterOperator): unknown {
  switch (SHAPES[operator]) {
    case "text":
      return "";
    case "list":
      return [];
    case "range":
      return [null, null];
    default:
      return null;
  }
}

const calendarDate = z.iso.date().refine((value) => value >= "0001-01-01");
const storable = z.string().refine((value) => value.isWellFormed() && !value.includes("\0"));
const scalar = z.union([storable, z.number(), z.boolean(), z.null()]);
const CHIP_VALUES = {
  text: storable.max(1000),
  scalar,
  list: z.array(storable).max(100),
  range: z.tuple([scalar, scalar]),
  none: z.null(),
};

/** Parses one chip from a saved URL so malformed chips can be dropped individually. */
export const filterChipSchema: z.ZodType<FilterChip> = z
  .object({
    field: z.string().min(1),
    operator: z.enum(Object.keys(SHAPES) as FilterOperator[]),
    value: z.unknown(),
  })
  .refine(({ operator, value }) => CHIP_VALUES[SHAPES[operator]].safeParse(value).success);
