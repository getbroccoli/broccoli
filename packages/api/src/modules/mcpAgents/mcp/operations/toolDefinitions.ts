import { z } from "zod";

import { MAX_PAGE_SIZE } from "./valuesSchema";

/** Longer than any question about what the app can do. */
const MAX_QUERY_LENGTH = 200;
/** Longer than any operation's name. */
const MAX_NAME_LENGTH = 200;
/** More than a request's token limit lets through. */
const MAX_FIELDS_LENGTH = 20_000;

export const FIND_OPERATIONS = {
  title: "Find operations",
  description:
    "Finds what Broccoli's app can do when no other tool fits, such as editing an expense or handing out an asset. Search with a few words (“change an expense”), or give an operation's exact name for its full types. Each match has its values as JSON Schema and the types it returns.",
  inputSchema: { query: z.string().trim().min(1).max(MAX_QUERY_LENGTH) },
  outputSchema: {
    operations: z.array(
      z.object({
        operation: z.string(),
        kind: z.enum(["read", "write"]).describe("read: use run_read. write: use run_write."),
        description: z.string(),
        values: z.record(z.string(), z.unknown()),
        returns: z.string(),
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
};

const RUN_OUTPUT = {
  result: z.unknown(),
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
    "Runs one read operation from find_operations as the person, with their permissions. Changes nothing.",
  inputSchema: RUN_INPUT,
  outputSchema: RUN_OUTPUT,
  annotations: { readOnlyHint: true },
};

export const RUN_WRITE = {
  title: "Run a write",
  description:
    "Runs one write operation from find_operations as the person, with their permissions. A list in its values usually replaces the whole list, so read the record first. Broccoli saves it at once: show the person the change first, unless they asked for exactly that.",
  inputSchema: RUN_INPUT,
  outputSchema: RUN_OUTPUT,
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
};
