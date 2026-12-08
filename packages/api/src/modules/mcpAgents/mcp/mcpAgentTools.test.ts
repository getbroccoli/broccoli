import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { expect, it } from "vitest";
import { PrincipalSecurityContext } from "@broccoli/sdk/security";
import type { AgentToolPart } from "@broccoli/sdk/agents";

import type { AgentActivityService } from "../../../core/agentAccess";
import { createLogger } from "../../../core/logger";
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
