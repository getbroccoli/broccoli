import type { ServerResponse } from "node:http";
import { buildSchema } from "graphql";

import { createAgentOperations } from "../../src/modules/mcpAgents/mcp";

/** Pages without actions, for a module built without the rest of the app. */
export const noAppPages = {
  actions: () => ({}),
  call: () => Promise.reject(new Error("There are no page actions")),
};

/** The agent's operations of an app that has none, for a test of the other tools. */
export const noAgentOperations = createAgentOperations(
  {
    schema: buildSchema("type Query { unused: Boolean }"),
    execute: () => Promise.reject(new Error("There is no GraphQL API")),
  },
  noAppPages,
);

/** The same, for a test that registers the tools itself. */
export const noOperationRunner = noAgentOperations.runnerFor(
  { origin: "https://example.com" } as never,
  {} as ServerResponse,
);
