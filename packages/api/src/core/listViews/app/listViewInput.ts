import { invalidInput } from "@getbroccoli/sdk";
import { z } from "zod";

/** The longest name a saved view may have, trimmed. */
export const MAX_LIST_VIEW_NAME_LENGTH = 60;

/** The most chips a saved view may hold, matching the filter bar's condition limit. */
const MAX_LIST_VIEW_CHIPS = 20;

/** The most values one list chip may hold, matching the record port's filter limit. */
const MAX_CHIP_LIST_VALUES = 100;

/** The longest text a text chip may hold, matching the record port's text filter limit. */
const MAX_CHIP_TEXT_LENGTH = 1000;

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

const scalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const CHIP_VALUES = {
  text: z
    .string()
    .max(MAX_CHIP_TEXT_LENGTH)
    .refine((value) => value.isWellFormed() && !value.includes("\0")),
  scalar,
  list: z.array(z.string()).max(MAX_CHIP_LIST_VALUES),
  range: z.tuple([scalar, scalar]),
  none: z.null(),
} as const;

const chipSchema = z
  .object({
    field: z.string().min(1),
    operator: z.enum(Object.keys(OPERATOR_SHAPES) as ChipOperator[]),
    value: z.unknown(),
  })
  .refine(({ operator, value }) => CHIP_VALUES[OPERATOR_SHAPES[operator]].safeParse(value).success);

const chipsSchema = z.array(chipSchema).max(MAX_LIST_VIEW_CHIPS);

/** The trimmed view name, or a refusal naming the reason. */
export function parseListViewName(raw: string): string {
  const name = raw.trim();
  if (!name) throw invalidInput([{ field: "name", code: "required" }]);
  if (name.length > MAX_LIST_VIEW_NAME_LENGTH) {
    throw invalidInput([{ field: "name", code: "too_long" }]);
  }
  return name;
}

/** The stored chips array after checking the same shape the filter bar parses. */
export function parseListViewChips(raw: unknown): unknown[] {
  const parsed = chipsSchema.safeParse(raw);
  if (!parsed.success) throw invalidInput([{ field: "chips", code: "invalid" }]);
  return parsed.data;
}
