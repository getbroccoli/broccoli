import { z } from "zod";

import { type FieldShownWhen, fieldShownWhenSchema } from "./fieldShown";

/** The kinds of value a custom field holds. */
export const CUSTOM_FIELD_TYPES = [
  "text",
  "number",
  "date",
  "boolean",
  "choice",
  "person",
] as const;

export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

/** A custom field as a module declares it in its manifest, before defaults apply. */
export interface CustomFieldDeclaration {
  /** `<module id>.<name>`, stable for good, such as `acme.territory`. */
  id: string;
  /** The GraphQL type of the records it is on, such as `Employee`. */
  on: string;
  type: CustomFieldType;
  label: string;
  /** Orders the fields of one record type across modules, ascending. */
  position: number;
  /** Asks for a column in the record type's list, once the list shows custom fields; false by default. */
  inList?: boolean;
  /** Readable only through a grant that names it; false by default. */
  sensitive?: boolean;
  /** An inactive field leaves current values and edits but keeps its values and history; true by default. */
  active?: boolean;
  /** A choice's options, at least one; none for other types. */
  options?: { id: string; label: string; position: number; active?: boolean }[];
  /** Shows the field only while another field of the record holds one of these values. */
  shownWhen?: FieldShownWhen;
}

/** A custom field with its defaults applied. */
export interface CustomFieldDefinition {
  id: string;
  on: string;
  type: CustomFieldType;
  label: string;
  position: number;
  inList: boolean;
  sensitive: boolean;
  active: boolean;
  /** Empty for types other than choice. */
  options: CustomFieldOption[];
  /** Absent: the field always shows. */
  shownWhen?: FieldShownWhen;
}

/** One option of a choice; an inactive one stays on the records that hold it and can't be picked. */
export interface CustomFieldOption {
  /** Stable for good, such as `north`. */
  id: string;
  label: string;
  position: number;
  active: boolean;
}

/** A stored value: text, date, choice and person a string, number a number, boolean a boolean. */
export type CustomFieldValue = string | number | boolean;

/** A record's custom field values by field id; a missing key is empty. */
export type CustomFieldValues = Readonly<Record<string, CustomFieldValue>>;

// Postgres cannot store a NUL in JSONB.
const LABEL = z
  .string()
  .trim()
  .min(1)
  .regex(/^[^\0]*$/);

const optionSchema = z.strictObject({
  id: z.string().regex(/^[a-z][a-zA-Z0-9_]*$/),
  label: LABEL,
  position: z.number(),
  active: z.boolean().default(true),
});

/** Parses a declaration, options in position order; refuses options on a type other than choice, a choice without any, repeated option ids, and a rule on the field itself. */
export const customFieldDeclarationSchema: z.ZodType<
  CustomFieldDefinition,
  CustomFieldDeclaration
> = z
  .strictObject({
    id: z.string(),
    on: z.string(),
    type: z.enum(CUSTOM_FIELD_TYPES),
    label: LABEL,
    position: z.number(),
    inList: z.boolean().default(false),
    sensitive: z.boolean().default(false),
    active: z.boolean().default(true),
    options: z.array(optionSchema).default([]),
    shownWhen: fieldShownWhenSchema.optional(),
  })
  .refine(
    ({ type, options }) =>
      (type === "choice") === options.length > 0 &&
      new Set(options.map(({ id }) => id)).size === options.length,
    { path: ["options"] },
  )
  .refine(({ id, shownWhen }) => shownWhen?.field !== id, { path: ["shownWhen"] })
  .transform((field) => ({
    ...field,
    options: field.options.toSorted((a, b) => a.position - b.position),
  }));
