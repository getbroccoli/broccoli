import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { expect, it, vi } from "vitest";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import type { AgentToolPart } from "@getbroccoli/sdk/agents";

import { noOperationRunner } from "#test/support";
import type { AgentActivityService } from "../../../core/agentAccess";
import { createLogger } from "../../../core/logger";
import type { SlotPreparation } from "../../../core/sandboxes";
import type { McpAgentToolService } from "../app";
import { registerMcpAgentTools } from "./mcpAgentTools";

it("refuses a module's tool that it gave no scope, which no scope check would guard", () => {
  const unscoped: AgentToolPart = {
    scopes: {},
    register: (server) => server.registerTool("unscoped", {}, () => ({ content: [] })),
  };

  expect(() =>
    registerMcpAgentTools(
      new McpServer({ name: "test", version: "1" }),
      {
        ctx: PrincipalSecurityContext.system(),
        clientId: "client",
        origin: "https://example.com",
        reach: null,
      },
      {
        tools: {} as McpAgentToolService,
        toolParts: [{ module: "acme.example", part: unscoped }],
        operations: noOperationRunner,
        activity: {} as AgentActivityService,
        logger: createLogger("silent"),
      },
    ),
  ).toThrow("The agent tool unscoped has no scope");
});

const SANDBOX_TOOL_NAMES = [
  "sandbox_call",
  "sandbox_logs",
  "sandbox_mail",
  "sandbox_request_review",
  "sandbox_reset",
  "sandbox_sign_in_as",
  "sandbox_start",
  "sandbox_status",
  "sandbox_stop",
  "sandbox_submit_candidate",
  "sandbox_update",
];

it("lists every sandbox tool before the first sandbox, and answers sandbox_start with a preparing state", async () => {
  const prepare = vi.fn(() => Promise.resolve());
  const client = await agentBeforeTheFirstSandbox(prepare);

  const names = (await client.listTools()).tools.map(({ name }) => name);
  const started = await client.callTool({ name: "sandbox_start", arguments: { name: "Demo" } });

  expect(
    names.filter((name) => name.startsWith("sandbox_") && name !== "sandbox_module_guide").sort(),
  ).toEqual(SANDBOX_TOOL_NAMES);
  expect(prepare).toHaveBeenCalledWith("AGENT");
  expect(started.structuredContent).toMatchObject({ state: "PREPARING", retryAfterSeconds: 30 });
});

it("answers sandbox_submit_candidate before the first sandbox with a preparing state, not an error", async () => {
  const prepare = vi.fn(() => Promise.resolve());
  const client = await agentBeforeTheFirstSandbox(prepare);

  const answered = await client.callTool({ name: "sandbox_submit_candidate", arguments: {} });

  expect(prepare).toHaveBeenCalledWith("AGENT");
  expect(answered.isError).toBeFalsy();
  expect(answered.structuredContent).toMatchObject({ state: "PREPARING", retryAfterSeconds: 30 });
});

it("answers a tool for a running sandbox before the first sandbox by pointing to sandbox_start", async () => {
  const prepare = vi.fn(() => Promise.resolve());
  const client = await agentBeforeTheFirstSandbox(prepare);

  const answered = await client.callTool({ name: "sandbox_status", arguments: {} });

  expect(prepare).not.toHaveBeenCalled();
  expect(answered.isError).toBe(true);
  expect(JSON.stringify(answered.content)).toContain("start one with sandbox_start");
});

it.for([
  { reason: "missing", noteArgs: {} },
  { reason: "blank", noteArgs: { note: "   " } },
])("refuses sandbox_request_review when the release note is $reason", async ({ noteArgs }) => {
  const client = await agentBeforeTheFirstSandbox(() => Promise.resolve());

  const answered = await client.callTool({
    name: "sandbox_request_review",
    arguments: { sandboxId: "00000000-0000-4000-8000-000000000001", ...noteArgs },
  });

  expect(answered).toMatchObject({
    isError: true,
    content: [{ type: "text", text: expect.stringContaining("Pass a release note") as string }],
  });
});

/** An agent with write scope, connected to an installation that can only ask for its agent slot. */
async function agentBeforeTheFirstSandbox(prepare: () => Promise<void>): Promise<Client> {
  const server = new McpServer({ name: "test", version: "1" });
  const ctx = {
    requireOwnIdentity: () => undefined,
    require: () => undefined,
    scopes: ["agent:write"],
  } as unknown as PrincipalSecurityContext;
  registerMcpAgentTools(
    server,
    { ctx, clientId: "client", origin: "https://example.com", reach: null },
    {
      tools: {} as McpAgentToolService,
      toolParts: [],
      operations: noOperationRunner,
      activity: { recordCall: () => Promise.resolve() } as unknown as AgentActivityService,
      logger: createLogger("silent"),
      sandboxes: { preparation: { prepare } as unknown as SlotPreparation },
    },
  );
  const [serverEnd, clientEnd] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "agent", version: "1" });
  await Promise.all([server.connect(serverEnd), client.connect(clientEnd)]);
  return client;
}
