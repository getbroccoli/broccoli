import { z } from "zod";

/** A value read from the page's state. */
export const stateReadSchema = z.object({ $state: z.string() }).strict();

/** A Phosphor component name, such as `Check`. */
export const phosphorIcon = z.string().regex(/^[A-Z][A-Za-z0-9]{0,40}$/);

/** An overflow menu or sub-menu: an optional label and an optional Phosphor icon. */
export const menuPropsSchema = z
  .object({ label: z.string().trim().min(1).optional(), icon: phosphorIcon.optional() })
  .strict();

/** A text the page holds, written as `text`, or one it reads from its state or from the item a repeat shows. */
export function dynamicText(text: z.ZodString) {
  return z.union([
    text,
    stateReadSchema,
    z.object({ $item: z.string() }).strict(),
    z.object({ $index: z.literal(true) }).strict(),
  ]);
}

/** A `Tab`'s props: its label, and either what its list says of it or the page it opens. */
export const tabPropsSchema = z
  .object({
    label: z.string().trim().min(1).max(40),
    count: z.boolean().optional(),
    hideWhenEmpty: z.boolean().optional(),
    page: z.string().min(1).optional(),
    requiresProfile: z.string().min(1).optional(),
  })
  .strict();
