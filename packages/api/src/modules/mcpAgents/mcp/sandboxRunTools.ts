import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { AgentToolRun } from "@getbroccoli/sdk/agents";

import type { SandboxReadoutService, SandboxService } from "../../../core/sandboxes";
import type { AgentCaller } from "./mcpAgentTools";
import {
  SANDBOX_CALL,
  SANDBOX_LOGS,
  SANDBOX_MAIL,
  SANDBOX_SIGN_IN_AS,
} from "./sandboxToolDefinitions";

/** The tools that act inside a running sandbox: sign in, call, read its logs and mail. */
export function registerSandboxRunTools(
  server: McpServer,
  { ctx, origin }: AgentCaller,
  {
    sandboxes,
    readouts,
    demoOwnerName,
  }: { sandboxes: SandboxService; readouts?: SandboxReadoutService; demoOwnerName: string },
  run: AgentToolRun,
): void {
  const collected = (): SandboxReadoutService => {
    if (readouts) return readouts;
    throw new ApplicationError("UNAVAILABLE", "This Broccoli does not collect sandbox output.");
  };
  server.registerTool("sandbox_sign_in_as", SANDBOX_SIGN_IN_AS, (input) =>
    run({
      tool: "sandbox_sign_in_as",
      answer: () => {
        collected();
        refuseSampleOwner(input.personName, demoOwnerName);
        return sandboxes.openSampleTicket(ctx, input, () => Promise.resolve(origin));
      },
    }),
  );
  server.registerTool("sandbox_call", SANDBOX_CALL, (input, { signal }) =>
    run({
      tool: "sandbox_call",
      answer: () => {
        refuseSampleOwner(input.personName, demoOwnerName);
        return collected().callGraphql(ctx, input, sandboxes.sampleTicket, signal);
      },
    }),
  );
  server.registerTool(
    "sandbox_logs",
    SANDBOX_LOGS,
    ({ since, before, minLevel, ...input }, { signal }) =>
      run({
        tool: "sandbox_logs",
        answer: async () => {
          const page = await collected().readLogs(
            ctx,
            {
              ...input,
              since: since === undefined ? null : new Date(since),
              before: before ?? null,
              minLevel: minLevel ?? null,
            },
            signal,
          );
          const entries = page.entries.map(({ seq, at, stream, level, text, truncated }) => ({
            seq,
            at,
            stream,
            level,
            text,
            truncated,
          }));
          return { ...page, entries };
        },
        countOf: ({ entries }) => entries.length,
      }),
  );
  server.registerTool("sandbox_mail", SANDBOX_MAIL, ({ before, ...input }, { signal }) =>
    run({
      tool: "sandbox_mail",
      answer: () => collected().readMail(ctx, { ...input, before: before ?? null }, signal),
      countOf: ({ mail }) => mail.length,
    }),
  );
}

/** The sandbox excludes the demo owner from sample people, so a ticket naming them only fails on open. */
function refuseSampleOwner(personName: string, demoOwnerName: string): void {
  // shortcut: name match covers the stock demo owner only; a starting-data mode with another owner still gets the sandbox's refusal.
  if (personName === demoOwnerName) {
    throw invalidInput([{ field: "personName", code: "owner_not_sample" }]);
  }
}
