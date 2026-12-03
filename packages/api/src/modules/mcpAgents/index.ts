import { readFileSync } from "node:fs";
import { readSdl } from "@broccoli/sdk/graphql";
import type { ModuleDependencies } from "@broccoli/sdk/module";

import {
  createAgentActivityService,
  createAgentConnectionService,
  deleteOldAgentActivityJob,
} from "../../core/agentAccess";
import type { TaskService } from "../../core/tasks";
import { createMcpAgentToolService } from "./app";
import { createResolvers } from "./graphql";
import { type AgentToolPart, mcpAgentRouter } from "./mcp";
import type { BuiltInModuleManifest } from "../../core/moduleManifest";

// Public values.
export { createMcpAgentToolService, NO_EMPLOYEE } from "./app";

// Public types.
export type { AgentToolPart } from "./mcp";

/**
 * A person's own agent, such as Claude, ChatGPT, Claude Code or Codex, connected over MCP: it
 * acts as that person, with their permissions, through the tools offered here.
 */
export function mcpAgentsModule(
  dependencies: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
    /** The tools of the modules the build runs. */
    toolParts: readonly AgentToolPart[];
    tasks: Pick<TaskService, "listMyTasks" | "issueDecisionToken" | "markDone">;
  },
): BuiltInModuleManifest {
  const { logger } = dependencies;
  const tools = createMcpAgentToolService(dependencies);
  const activity = createAgentActivityService(dependencies);
  return {
    name: "mcpAgents",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(createAgentConnectionService(dependencies), activity),
    router: (_resolveSecurity, publicOrigin, resolveAgentSecurity) =>
      mcpAgentRouter(publicOrigin, resolveAgentSecurity, {
        tools,
        toolParts: dependencies.toolParts,
        activity,
        logger,
      }),
    jobs: deleteOldAgentActivityJob({ activity, logger }),
  };
}
