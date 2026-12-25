import { invalidInput, parseUuid } from "@getbroccoli/sdk";
import { z } from "zod";

import type { ListViewLayout } from "../db";

/** The longest name a saved view may have, trimmed. */
export const MAX_LIST_VIEW_NAME_LENGTH = 60;

/** The most chips a saved view may hold, matching the filter bar's condition limit. */
const MAX_LIST_VIEW_CHIPS = 20;

/** The most values one list chip may hold, matching the record port's filter limit. */
const MAX_CHIP_LIST_VALUES = 100;

/** The longest text a text chip may hold, matching the record port's text filter limit. */
const MAX_CHIP_TEXT_LENGTH = 1000;

const MAX_LIST_ID_BYTES = 512;
const MAX_BUILT_IN_LENGTH = 200;
const MAX_LIST_VIEW_COLUMNS = 500;
const MAX_JSON_BYTES = 64 * 1024;
export const MAX_LIST_VIEWS = 100;

const OPERATOR_SHAPES = {
  contains: "text",
  is: "scalar",
  isAnyOf: "list",
  notAnyOf: "list",
  isMe: "none",
  atLeast: "scalar",
  atMost: "scalar",
  between: "range",
  isEmpty: "none",
  isNotEmpty: "none",
} as const;

type ChipOperator = keyof typeof OPERATOR_SHAPES;

const storable = z.string().refine(isStorableString);
const scalar = z.union([storable, z.number(), z.boolean(), z.null()]);
const CHIP_VALUES = {
  text: storable.max(MAX_CHIP_TEXT_LENGTH),
  scalar,
  list: z.array(storable).max(MAX_CHIP_LIST_VALUES),
  range: z.tuple([scalar, scalar]),
  none: z.null(),
} as const;

const chipSchema = z
  .object({
    field: z.string().min(1).max(MAX_CHIP_TEXT_LENGTH).refine(isStorableString),
    operator: z.enum(Object.keys(OPERATOR_SHAPES) as ChipOperator[]),
    value: z.unknown(),
  })
  .refine(({ operator, value }) => CHIP_VALUES[OPERATOR_SHAPES[operator]].safeParse(value).success);

const chipsSchema = z.array(chipSchema).max(MAX_LIST_VIEW_CHIPS);

const layoutText = storable.max(MAX_CHIP_TEXT_LENGTH);
const layoutSchema = z.object({
  sort: layoutText.nullable().default(null),
  group: layoutText.nullable().default(null),
  columns: z.array(layoutText).max(MAX_LIST_VIEW_COLUMNS).nullable().default(null),
});

/** The trimmed view name, or a refusal naming the reason. */
export function parseListViewName(raw: string): string {
  const name = raw.trim();
  if (!name) throw invalidInput([{ field: "name", code: "required" }]);
  if (name.length > MAX_LIST_VIEW_NAME_LENGTH) {
    throw invalidInput([{ field: "name", code: "too_long" }]);
  }
  if (!isStorableString(name)) throw invalidInput([{ field: "name", code: "invalid" }]);
  return name;
}

/** A list id a saved view may be stored under: nonempty, bounded and safe as an identifier. */
export function parseListId(raw: string): string {
  if (
    raw.length === 0 ||
    Buffer.byteLength(raw, "utf8") > MAX_LIST_ID_BYTES ||
    !isStorableString(raw) ||
    /[\s\p{C}]/u.test(raw)
  ) {
    throw invalidInput([{ field: "listId", code: "invalid" }]);
  }
  return raw;
}

/** The view row ids to reorder: unique UUIDs within the saved-view budget. */
export function parseListViewIds(raw: readonly unknown[]): string[] {
  if (!Array.isArray(raw) || raw.length > MAX_LIST_VIEWS) {
    throw invalidInput([{ field: "ids", code: "invalid" }]);
  }
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    const id = typeof value === "string" ? parseUuid(value) : null;
    if (!id || seen.has(id)) throw invalidInput([{ field: "ids", code: "invalid" }]);
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

/** A module view slug a saved override may be stored under. */
export function parseBuiltIn(raw: string, field = "builtIn"): string {
  if (
    raw.length === 0 ||
    raw.length > MAX_BUILT_IN_LENGTH ||
    !/^[\p{L}\p{N}][\p{L}\p{N}-]*$/u.test(raw)
  ) {
    throw invalidInput([{ field, code: "invalid" }]);
  }
  return raw;
}

/** The module view a new own view copies; a view that exists keeps the one it was made with. */
export function parseBasedOn(input: {
  id?: string | null;
  builtIn?: string | null;
  basedOn?: string | null;
}): string | null {
  if (input.basedOn == null) return null;
  if (input.id != null || input.builtIn != null) {
    throw invalidInput([{ field: "basedOn", code: "invalid" }]);
  }
  return parseBuiltIn(input.basedOn, "basedOn");
}

/** The stored chips array after checking the same shape the filter bar parses. */
export function parseListViewChips(raw: unknown): unknown[] {
  const parsed = chipsSchema.safeParse(raw);
  if (!parsed.success) throw invalidInput([{ field: "chips", code: "invalid" }]);
  refuseOversized("chips", parsed.data);
  return parsed.data;
}

/** The layout to store, or undefined when the save leaves the stored one alone. */
export function parseListViewLayout(raw: unknown): ListViewLayout | undefined {
  if (raw == null) return undefined;
  const parsed = layoutSchema.safeParse(raw);
  if (!parsed.success) throw invalidInput([{ field: "layout", code: "invalid" }]);
  refuseOversized("layout", parsed.data);
  return parsed.data;
}

function refuseOversized(field: string, value: unknown): void {
  if (Buffer.byteLength(JSON.stringify(value), "utf8") > MAX_JSON_BYTES) {
    throw invalidInput([{ field, code: "too_long" }]);
  }
}

function isStorableString(value: string): boolean {
  return value.isWellFormed() && !value.includes("\0");
}
