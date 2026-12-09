import type { AgentToolPart } from "@getbroccoli/sdk/agents";
import type { Records } from "@getbroccoli/sdk/records";
import { z } from "zod";

import { ITEM_RECORD_TYPE } from "../app";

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

/** The example module's agent tool, proving a module can attach a file through the records handle. */
export function attachFileAgentTools(records: Records): AgentToolPart {
  return {
    scopes: { example_attach_file: { scope: "broccoli:write" } },
    register(server, ctx, run, call) {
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
