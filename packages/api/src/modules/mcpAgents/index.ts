import { readFileSync } from "node:fs";
import { readSdl } from "@getbroccoli/sdk/graphql";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import {
  type AgentTokenService,
  createAgentActivityService,
  createAgentConnectionService,
  deleteOldAgentActivityJob,
} from "../../core/agentAccess";
import type { Deployment } from "../../core/env";
import { createFileStorageService } from "../../core/files";
import {
  createBuildApprovals,
  managedSlotPreparation,
  type ReleaseCapability,
  type SandboxReadoutService,
  type SandboxService,
} from "../../core/sandboxes";
import { ensureSecret } from "../../core/secrets";
import type { ModuleOptionsService } from "../../core/moduleOptions";
import type { TaskService } from "../../core/tasks";
import { employeeDirectory } from "../employees";
import { createModulePackageService, modulePackageCatalog } from "../modulePackages";
import { closeReviewOnPublish, createMcpAgentToolService, createSandboxReviewService } from "./app";
import { createResolvers } from "./graphql";
import { mcpAgentRouter, type ModuleToolPart } from "./mcp";
import type { BuiltInModuleManifest } from "../../core/moduleManifest";

// Public values.
export { createMcpAgentToolService } from "./app";

type McpAgentsDependencies = Pick<
  ModuleDependencies,
  "orm" | "transact" | "logger" | "dataDir" | "secretBox"
> & {
  /** The tools of the modules the build runs, each with its module id. */
  toolParts: readonly ModuleToolPart[];
  /** The caller's tokens, for their list, options, creation and revocation. */
  agentTokens: AgentTokenService;
  tasks: Pick<
    TaskService,
    "listMyTasks" | "issueDecisionToken" | "markDone" | "createTask" | "cancelOpenOnRecord"
  >;
  moduleOptions: Pick<ModuleOptionsService, "list" | "update">;
  /** Live's sandboxes; the sandbox tools are offered with an agent slot, or one it can prepare. */
  sandboxSettings: {
    deployment: Deployment;
    /** Live's release, with which the owner's agent may publish what it marks ready. */
    release?: string;
    releaseIdentity?: string;
    releaseCapability?: ReleaseCapability;
    sandboxes?: SandboxService;
    sandboxReadouts?: SandboxReadoutService;
  };
  /** The demo owner's name, which the sample tools refuse to sign in as. */
  demoOwnerName: string;
};

/**
 * A person's own agent, such as Claude, ChatGPT, Claude Code or Codex, connected over MCP: it
 * acts as that person, with their permissions, through the tools offered here.
 */
export function mcpAgentsModule(dependencies: McpAgentsDependencies): BuiltInModuleManifest {
  const { logger } = dependencies;
  const tools = createMcpAgentToolService(dependencies);
  const activity = createAgentActivityService(dependencies);
  const connections = createAgentConnectionService(dependencies);
  const sandboxTools = sandboxToolsOf(dependencies, connections);
  return {
    name: "mcpAgents",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(connections, activity, dependencies.agentTokens),
    router: (_resolveSecurity, publicOrigin, resolveAgentSecurity, requestLiveRestart) =>
      mcpAgentRouter(publicOrigin, resolveAgentSecurity, {
        requestLiveRestart,
        tools,
        toolParts: dependencies.toolParts,
        activity,
        logger,
        sandboxes: sandboxTools,
      }),
    eventsBeforeCommit: closeReviewOnPublish({ ...dependencies, directoryOf: employeeDirectory }),
    jobs: deleteOldAgentActivityJob({ activity, logger }),
  };
}

function sandboxToolsOf(
  dependencies: McpAgentsDependencies,
  connections: ReturnType<typeof createAgentConnectionService>,
) {
  const { deployment, sandboxes, sandboxReadouts } = dependencies.sandboxSettings;
  const preparation = managedSlotPreparation(
    dependencies,
    deployment,
    sandboxes?.composedSlots ?? [],
  );
  if (!sandboxes) return preparation?.canPrepare("AGENT") ? { preparation } : undefined;
  if (!sandboxes.composedSlots.includes("AGENT") && !preparation?.canPrepare("AGENT")) {
    return undefined;
  }
  return {
    sandboxes,
    preparation,
    readouts: sandboxReadouts,
    demoOwnerName: dependencies.demoOwnerName,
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
      publishing: publishingOf(dependencies),
    }),
  };
}

/** Publishing for the owner's agent, where live knows its release. */
function publishingOf(dependencies: McpAgentsDependencies) {
  const { release, releaseIdentity, releaseCapability } = dependencies.sandboxSettings;
  return release === undefined
    ? undefined
    : createBuildApprovals({
        ...dependencies,
        release,
        releaseIdentity,
        releaseCapability,
        packages: modulePackageCatalog,
      });
}
