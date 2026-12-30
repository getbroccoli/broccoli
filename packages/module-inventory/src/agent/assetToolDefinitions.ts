import { z } from "zod";

const NAMED = z.object({ id: z.string(), name: z.string() });

const ASSET = z.object({
  id: z.string(),
  tag: z.string(),
  title: z.string(),
  model: NAMED,
  category: NAMED,
  status: z.string(),
  condition: z.string().nullable(),
  serialNumber: z.string().nullable(),
  holder: NAMED.nullable(),
  holderSince: z.string().nullable(),
  returnBy: z.string().nullable(),
  reservedFor: NAMED.nullable(),
  reservedFrom: z.string().nullable(),
  location: NAMED.nullable(),
  supportContact: z.string().nullable(),
  supportInstructions: z.string().nullable(),
  fields: z.record(z.string(), z.unknown()),
});

const ANSWER = {
  assets: z.array(ASSET),
  hasMore: z.boolean(),
  reason: z.string().nullable(),
};

const FIND_INPUT = {
  query: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .describe("A tag, serial number or model name, up to 100 characters."),
  first: z
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .describe("How many to return, from 1 to 50. Omit it for 20."),
};

/** The search a connected agent sends. A blank, oversized or badly paged search is refused. */
export const findAssetsInput = z.object(FIND_INPUT);

export const LIST_MY_ASSETS = {
  title: "List my assets",
  description: "The assets the signed-in person holds, tag first.",
  outputSchema: ANSWER,
  annotations: { readOnlyHint: true },
};

export const FIND_ASSETS = {
  title: "Find assets",
  description:
    "Assets the person may see whose tag, serial number or model name matches. A short number is a tag.",
  inputSchema: FIND_INPUT,
  outputSchema: ANSWER,
  annotations: { readOnlyHint: true },
};
