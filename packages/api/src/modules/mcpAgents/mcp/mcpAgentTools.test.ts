import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { expect, it, vi } from "vitest";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import type { AgentToolPart } from "@getbroccoli/sdk/agents";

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
        activity: {} as AgentActivityService,
        logger: createLogger("silent"),
      },
    ),
  ).toThrow("The agent tool unscoped has no scope");
});

it("offers only sandbox_start before the first sandbox, and answers it with a preparing state", async () => {
  const prepare = vi.fn(() => Promise.resolve());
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
      activity: { recordCall: () => Promise.resolve() } as unknown as AgentActivityService,
      logger: createLogger("silent"),
      sandboxes: { preparation: { prepare } as unknown as SlotPreparation },
    },
  );
  const [serverEnd, clientEnd] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "agent", version: "1" });
  await Promise.all([server.connect(serverEnd), client.connect(clientEnd)]);

  const names = (await client.listTools()).tools.map(({ name }) => name);
  const started = await client.callTool({ name: "sandbox_start", arguments: { name: "Demo" } });

  expect(names).toContain("sandbox_start");
  expect(names).not.toContain("sandbox_status");
  expect(prepare).toHaveBeenCalledWith("AGENT");
  expect(started.structuredContent).toMatchObject({ state: "PREPARING", retryAfterSeconds: 30 });
});
