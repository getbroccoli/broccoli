import { z } from "zod";

/** The kinds of input a form without a record takes: a line of text, an email address or a longer text. */
export const RECORD_FORM_INPUT_KINDS = ["text", "email", "long_text"] as const;

export type RecordFormInputKind = (typeof RECORD_FORM_INPUT_KINDS)[number];

/** Most characters each kind of input holds: a name, an address as email allows, a few paragraphs. */
export const MAX_INPUT_LENGTHS = {
  text: 200,
  email: 254,
  long_text: 4000,
} as const satisfies Record<RecordFormInputKind, number>;

/** Most inputs one form takes, to keep pages small. */
const MAX_FORM_INPUTS = 20;

/**
 * A `RecordForm` of inputs only, reading no record: each input writes `<state>/<name>`, which a
 * step's values return, checked on the server against its kind.
 */
export const recordFormInputsSchema = z
  .object({
    inputs: z
      .array(
        z
          .object({
            // A segment of a state path, as a step's values name it.
            name: z.string().regex(/^[A-Za-z][A-Za-z0-9]*$/),
            label: z.string().min(1),
            kind: z.enum(RECORD_FORM_INPUT_KINDS),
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
