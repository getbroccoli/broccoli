import { z } from "zod";

/** A value read from the page's state. */
export const stateReadSchema = z.object({ $state: z.string() }).strict();

/** A text the page holds, written as `text`, or one it reads from its state or from the item a repeat shows. */
export function dynamicText(text: z.ZodString) {
  return z.union([
    text,
    stateReadSchema,
    z.object({ $item: z.string() }).strict(),
    z.object({ $index: z.literal(true) }).strict(),
  ]);
}
