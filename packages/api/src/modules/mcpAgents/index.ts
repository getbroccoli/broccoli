import {
  createAgentActivityService,
  createAgentConnectionService,
  deleteOldAgentActivityJob,
} from "../../core/agentAccess";
import { readSdl } from "../../core/graphql";
import type { ModuleDependencies, ModuleManifest } from "../../core/moduleManifest";
import type { TaskService } from "../../core/tasks";
import { createMcpAgentToolService } from "./app";
import { createResolvers } from "./graphql";
import { type AgentToolPart, mcpAgentRouter } from "./mcp";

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
): ModuleManifest {
  const { logger } = dependencies;
  const tools = createMcpAgentToolService(dependencies);
  const activity = createAgentActivityService(dependencies);
  return {
    name: "mcpAgents",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql"),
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
