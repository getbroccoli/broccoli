import { expect, it } from "vitest";

import type { AgentActivityService } from "../../../core/agentAccess";
import { createLogger } from "../../../core/logger";
import { noAgentOperations } from "#test/support";
import type { McpAgentToolService } from "../app";
import { mcpAgentRouter } from "./mcpAgentRouter";

it("refuses a module's tool named like another, which would change that tool's scope", () => {
  expect(() =>
    mcpAgentRouter(
      () => Promise.resolve("https://example.com"),
      {
        ofToken: () => Promise.reject(new Error("not called")),
        ofConnection: () => Promise.reject(new Error("not called")),
      },
      {
        tools: {} as McpAgentToolService,
        toolParts: [
          {
            module: "acme.example",
            part: { scopes: { show_approval: { scope: "broccoli:read" } }, register: () => {} },
          },
        ],
        operations: noAgentOperations,
        activity: {} as AgentActivityService,
        logger: createLogger("silent"),
      },
    ),
  ).toThrow("The agent tool show_approval is offered twice");
});
