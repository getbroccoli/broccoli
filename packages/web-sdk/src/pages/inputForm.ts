import { z } from "zod";

/**
 * The kinds of input an `InputForm` takes: a line of text, an email address, a longer text or a
 * date. An object, not a list, so its declared type keeps this order from build to build.
 */
const INPUT_KINDS = { text: "text", email: "email", long_text: "long_text", date: "date" } as const;

/** The kind of an `InputForm`'s input. */
export type InputKind = keyof typeof INPUT_KINDS;

/** Most characters each kind of input holds: a name, an address as email allows, a few paragraphs, a `YYYY-MM-DD` day. */
export const MAX_INPUT_LENGTHS = {
  text: 200,
  email: 254,
  long_text: 4000,
  date: 10,
} as const satisfies Record<InputKind, number>;

/** Most inputs one form takes, to keep pages small. */
const MAX_FORM_INPUTS = 20;

/**
 * An `InputForm`'s props, reading no record: each input writes `<state>/<name>`, checked on the
 * server against its kind.
 */
export const inputFormPropsSchema = z
  .object({
    inputs: z
      .array(
        z
          .object({
            // A segment of a state path, as a step's values name it.
            name: z.string().regex(/^[A-Za-z][A-Za-z0-9]*$/),
            label: z.string().min(1),
            kind: z.enum(INPUT_KINDS),
            hint: z.string().trim().min(1).max(120).optional(),
            required: z.boolean().optional(),
          })
          .strict(),
      )
      .min(1)
      .max(MAX_FORM_INPUTS)
      .refine((inputs) => new Set(inputs.map(({ name }) => name)).size === inputs.length, {
        message: "Inputs repeat a name.",
      }),
    state: z.object({ $bindState: z.string() }).strict(),
  })
  .strict();
