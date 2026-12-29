import { z } from "zod";

import { MAX_PAGE_SIZE } from "./valuesSchema";

/** Longer than any question about what the app can do. */
const MAX_QUERY_LENGTH = 200;
/** Longer than any operation's name. */
const MAX_NAME_LENGTH = 200;
/** Longer than any file's name. */
const MAX_FILE_NAME_LENGTH = 255;
/** More than a request's token limit lets through. */
const MAX_FIELDS_LENGTH = 20_000;

export const FIND_OPERATIONS = {
  title: "Find operations",
  description:
    "Finds what Broccoli's app can do when no other tool fits, such as editing an expense, handing out an asset, or adding, importing or downloading a file. Search with a few words (“change an expense”) for a list of operations. Then give the exact name of the one you want, or a few with commas between them, for its values as JSON Schema and the types it returns. One that comes back without values didn't fit: ask for it alone.",
  inputSchema: { query: z.string().trim().min(1).max(MAX_QUERY_LENGTH) },
  outputSchema: {
    operations: z.array(
      z.object({
        operation: z.string(),
        kind: z.enum(["read", "write"]).describe("read: use run_read. write: use run_write."),
        description: z.string(),
        values: z.record(z.string(), z.unknown()).optional(),
        returns: z.string().optional(),
      }),
    ),
  },
  annotations: { readOnlyHint: true },
};

const RUN_INPUT = {
  operation: z
    .string()
    .max(MAX_NAME_LENGTH)
    .describe("The name find_operations gave, such as expenses.update."),
  values: z
    .record(z.string(), z.unknown())
    .optional()
    .describe(`The operation's values, by its JSON Schema. first is at most ${MAX_PAGE_SIZE}.`),
  fields: z
    .string()
    .max(MAX_FIELDS_LENGTH)
    .optional()
    .describe(
      "The fields to answer with, as a GraphQL selection without its outer braces, such as: edges { node { id merchant } }. Without it, Broccoli picks the plain ones.",
    ),
  file: z
    .object({
      name: z.string().min(1).max(MAX_FILE_NAME_LENGTH),
      text: z.string().optional(),
    })
    .strict()
    .optional()
    .describe(
      "For an operation that takes a file. With name alone, Broccoli answers a shell command that sends the file. With text, such as a CSV you hold, it runs at once.",
    ),
};

const RUN_OUTPUT = {
  result: z.unknown().optional(),
  link: z
    .object({
      command: z.string().describe("Run it in a shell once. It holds a secret: show it to nobody."),
      expiresAt: z.string(),
    })
    .optional(),
  errors: z
    .array(z.object({ message: z.string(), field: z.string() }))
    .optional()
    .describe("The fields Broccoli could not answer."),
  resultOmitted: z.literal(true).optional(),
  note: z.string().optional(),
};

export const RUN_READ = {
  title: "Run a read",
  description:
    "Runs one read operation from find_operations as the person, with their permissions. Changes nothing. A file comes as a link that saves it, and a short text or small image also in the answer.",
  inputSchema: RUN_INPUT,
  outputSchema: RUN_OUTPUT,
  annotations: { readOnlyHint: true },
};

export const RUN_WRITE = {
  title: "Run a write",
  description:
    'Runs one write operation from find_operations as the person, with their permissions. A list in its values usually replaces the whole list, so read the record first. Broccoli saves it at once: show the person the change first, unless they asked for exactly that. To send a file, give file. A "yes" to a question with a choice in it doesn\'t pick one: ask again.',
  inputSchema: RUN_INPUT,
  outputSchema: RUN_OUTPUT,
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
};
