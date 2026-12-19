import { ApplicationError, parseUuid } from "@getbroccoli/sdk";
import type { AgentToolPart } from "@getbroccoli/sdk/agents";
import { isFieldShown } from "@getbroccoli/sdk/customFields";
import type { Records } from "@getbroccoli/sdk/records";
import { z } from "zod";

import { ITEM_FIELDS, ITEM_RECORD_TYPE } from "../app";

const ATTACH_FILE = {
  title: "Attach a file to an item",
  description:
    "A one-time link to upload one file to an item you may change, for ten minutes. Run the returned command in your shell from the folder that holds the file; it answers with the attachment. Never put the file's bytes in a tool call.",
  inputSchema: {
    recordId: z.string().describe("The item's id."),
    fileName: z.string().describe("The file's name, whose extension gives its type."),
  },
  outputSchema: { uploadUrl: z.string(), expiresAt: z.string(), command: z.string() },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
};

const READ_ITEM = {
  title: "Read an item",
  description:
    "Read the title, linked asset's name and fields of an item you may see. A field its rule hides for the item's values is left out.",
  inputSchema: { recordId: z.string().describe("The item's id.") },
  outputSchema: {
    id: z.string(),
    title: z.string(),
    assetName: z.string().nullable(),
    values: z.record(z.string(), z.unknown()),
  },
  annotations: { readOnlyHint: true },
};

/** Example agent tools that use the same record access checks as pages. */
export function itemAgentTools(records: Records): AgentToolPart {
  return {
    scopes: {
      example_attach_file: { scope: "broccoli:write" },
      example_read_item: { scope: "broccoli:read" },
    },
    register(server, ctx, run, call) {
      server.registerTool("example_read_item", READ_ITEM, ({ recordId }) =>
        run({
          tool: "example_read_item",
          answer: async () => {
            const id = parseUuid(recordId);
            const item = id ? (await records.read(ctx, ITEM_RECORD_TYPE, [id])).get(id) : undefined;
            if (!item) throw new ApplicationError("NOT_FOUND", "Record not found.");
            const assetName = item.values.assetName;
            const shown = ITEM_FIELDS.filter((field) => isFieldShown(field, item.values));
            const values = Object.fromEntries(shown.map(({ name }) => [name, item.values[name]]));
            return {
              id: item.id,
              title: item.title,
              assetName: typeof assetName === "string" ? assetName : null,
              values,
            };
          },
        }),
      );
      server.registerTool("example_attach_file", ATTACH_FILE, (input) =>
        run({
          tool: "example_attach_file",
          answer: () =>
            records.attachmentUploadLink(ctx, {
              recordType: ITEM_RECORD_TYPE,
              recordId: input.recordId,
              fileName: input.fileName,
              origin: call.origin,
            }),
        }),
      );
    },
  };
}
