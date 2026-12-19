import { z } from "zod";

/**
 * When a field shows: only while another field of the same record, a choice or link without a rule
 * of its own, holds one of `values` (option ids or record ids). It hides; it does not protect.
 */
export interface FieldShownWhen {
  /** The controlling field's name, such as `custom.rightToWork`. */
  field: string;
  values: readonly string[];
}

/** Parses a rule: a field name and at least one distinct value. */
export const fieldShownWhenSchema = z.strictObject({
  field: z.string().min(1),
  values: z
    .array(z.string().min(1))
    .min(1)
    .refine((values) => new Set(values).size === values.length),
});

/**
 * Whether a field shows on a record with these values: always without a rule, otherwise only while
 * its controlling field holds one of the rule's values. A hidden field keeps its value.
 */
export function isFieldShown(
  field: { shownWhen?: FieldShownWhen | null },
  values: Readonly<Record<string, unknown>>,
): boolean {
  const rule = field.shownWhen;
  if (!rule) return true;
  const value = values[rule.field];
  return typeof value === "string" && rule.values.includes(value);
}
