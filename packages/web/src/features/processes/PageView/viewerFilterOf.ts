import type { RecordListFilter } from "@getbroccoli/web-sdk/pages";
import { z } from "zod";

export type ViewerFilterField = {
  name: string;
  kind: string;
  filterable: boolean;
  options?: readonly { id: string }[];
};

/** Keeps just the conditions the record port takes for the list's available fields. */
export function viewerFilterOf(
  asked: readonly unknown[],
  fields: readonly ViewerFilterField[],
): RecordListFilter[] {
  return asked.flatMap((input) => {
    if (typeof input !== "object" || input === null || !("field" in input)) return [];
    const field = fields.find(({ name }) => name === input.field);
    const schema = field && viewerFilterSchema(field);
    const result = schema?.safeParse(input);
    return result?.success ? [result.data] : [];
  });
}

/** The kinds the toolbar offers, with the same operator and value checks on address reads and edits. */
export function viewerFilterSchema(
  field: ViewerFilterField,
): z.ZodType<RecordListFilter> | undefined {
  if (!field.filterable) return undefined;
  const name = z.literal(field.name);
  switch (field.kind) {
    case "TEXT":
      return z.strictObject({ field: name, contains: searchableText });
    case "CHOICE": {
      const option = z
        .string()
        .refine((id) => Boolean(field.options?.some((choice) => choice.id === id)));
      return z.strictObject({ field: name, in: z.array(option).min(1).max(100) });
    }
    case "PERSON":
    case "PEOPLE":
      return z.union([
        z.strictObject({ field: name, equals: z.guid().transform((id) => id.toLowerCase()) }),
        z.strictObject({ field: name, isMe: z.literal(true) }),
      ]);
    case "BOOLEAN":
      return z.strictObject({ field: name, equals: z.boolean() });
    case "NUMBER":
      return boundsOf(name, z.number());
    case "DATE":
      return boundsOf(
        name,
        z.iso.date().refine((date) => date >= "0001"),
      );
  }
}

const searchableText = z
  .string()
  .min(1)
  .max(1000)
  .refine((text) => text.isWellFormed() && !text.includes("\0"));

function boundsOf(field: z.ZodLiteral<string>, bound: z.ZodType<number | string>) {
  return z
    .strictObject({ field, from: bound.optional(), to: bound.optional() })
    .refine(({ from, to }) => from !== undefined || to !== undefined);
}
