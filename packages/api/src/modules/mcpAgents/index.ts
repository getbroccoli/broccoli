import { readFileSync } from "node:fs";
import { readSdl } from "@broccoli/sdk/graphql";
import type { ModuleDependencies } from "@broccoli/sdk/module";
import type { AgentToolPart } from "@broccoli/sdk/agents";

import {
  createAgentActivityService,
  createAgentConnectionService,
  deleteOldAgentActivityJob,
} from "../../core/agentAccess";
import { createFileStorageService } from "../../core/files";
import type { SandboxReadoutService, SandboxService } from "../../core/sandboxes";
import { ensureSecret } from "../../core/secrets";
import type { ModuleOptionsService } from "../../core/moduleOptions";
import type { TaskService } from "../../core/tasks";
import { employeeDirectory } from "../employees";
import { createModulePackageService } from "../modulePackages";
import { createMcpAgentToolService, createSandboxReviewService } from "./app";
import { createResolvers } from "./graphql";
import { mcpAgentRouter } from "./mcp";
import type { BuiltInModuleManifest } from "../../core/moduleManifest";

// Public values.
export { createMcpAgentToolService } from "./app";

/**
 * A person's own agent, such as Claude, ChatGPT, Claude Code or Codex, connected over MCP: it
 * acts as that person, with their permissions, through the tools offered here.
 */
export function mcpAgentsModule(
  dependencies: Pick<ModuleDependencies, "orm" | "transact" | "logger" | "dataDir"> & {
    /** The tools of the modules the build runs. */
    toolParts: readonly AgentToolPart[];
    tasks: Pick<TaskService, "listMyTasks" | "issueDecisionToken" | "markDone" | "createTask">;
    moduleOptions: Pick<ModuleOptionsService, "list" | "update">;
    /** Live's sandboxes, where it has an agent slot; without them no sandbox tool is offered. */
    sandboxes?: SandboxService;
    sandboxReadouts?: SandboxReadoutService;
  },
): BuiltInModuleManifest {
  const { logger, sandboxes } = dependencies;
  const tools = createMcpAgentToolService(dependencies);
  const activity = createAgentActivityService(dependencies);
  const connections = createAgentConnectionService(dependencies);
  const sandboxTools = sandboxes && {
    sandboxes,
    readouts: dependencies.sandboxReadouts,
    packages: createModulePackageService({
      ...dependencies,
      files: createFileStorageService(),
      connections,
      uploadKey: () => ensureSecret(dependencies.dataDir, "encryption-key"),
    }),
    review: createSandboxReviewService({
      ...dependencies,
      sandboxes,
      directoryOf: employeeDirectory,
    }),
  };
  return {
    name: "mcpAgents",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(connections, activity),
    router: (_resolveSecurity, publicOrigin, resolveAgentSecurity) =>
      mcpAgentRouter(publicOrigin, resolveAgentSecurity, {
        tools,
        toolParts: dependencies.toolParts,
        activity,
        logger,
        sandboxes: sandboxTools,
      }),
    jobs: deleteOldAgentActivityJob({ activity, logger }),
  };
}
