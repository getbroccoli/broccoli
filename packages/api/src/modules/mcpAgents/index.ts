import { readFileSync } from "node:fs";
import { readSdl } from "@getbroccoli/sdk/graphql";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";

import {
  type AgentTokenService,
  createAgentActivityService,
  createAgentConnectionService,
  deleteOldAgentActivityJob,
} from "../../core/agentAccess";
import type { AppPageService } from "../../core/appPages";
import type { Deployment } from "../../core/env";
import { createFileStorageService, type FileOperation } from "../../core/files";
import {
  managedSlotPreparation,
  type BuildApprovals,
  type SandboxReadoutService,
  type SandboxService,
} from "../../core/sandboxes";
import { ensureSecret } from "../../core/secrets";
import { moduleOffRepository } from "../../core/moduleOff";
import type { ModuleOptionsService } from "../../core/moduleOptions";
import type { TaskService } from "../../core/tasks";
import { employeeDirectory } from "../employees";
import { createModulePackageService } from "../modulePackages";
import {
  closeReviewOnPublish,
  createAgentFileLinkService,
  createMcpAgentToolService,
  createSandboxReviewService,
} from "./app";
import { createResolvers } from "./graphql";
import { createAgentOperations, mcpAgentRouter, type ModuleToolPart } from "./mcp";
import type { BuiltInModuleManifest } from "../../core/moduleManifest";
import { stopOf } from "../../core/liveStop";

// Public values.
export { createMcpAgentToolService } from "./app";

type McpAgentsDependencies = Pick<
  ModuleDependencies,
  "orm" | "transact" | "logger" | "dataDir" | "secretBox"
> & {
  /** The tools of the modules the build runs, each with its module id. */
  toolParts: readonly ModuleToolPart[];
  /** The pages' actions, which an agent runs as operations; read once the modules are composed. */
  appPages: () => Pick<AppPageService, "actions" | "call">;
  /** What sends or gets a file in every module, which an agent runs as operations; read once composed. */
  fileOperations: () => readonly FileOperation[];
  /** Every record type, which an agent finds by its label; read once composed. */
  recordTypes: () => RecordTypeRegistry;
  /** The caller's tokens, for their list, options, creation and revocation. */
  agentTokens: AgentTokenService;
  tasks: Pick<
    TaskService,
    | "listMyTasks"
    | "readTask"
    | "issueDecisionToken"
    | "markDone"
    | "createTask"
    | "cancelOpenOnRecord"
  >;
  moduleOptions: Pick<ModuleOptionsService, "list" | "update">;
  /** Live's sandboxes; the sandbox tools are offered with an agent slot, or one it can prepare. */
  sandboxSettings: {
    deployment: Deployment;
    sandboxes?: SandboxService;
    sandboxReadouts?: SandboxReadoutService;
  };
  /** Live's build approvals, through which an owner's token that may publish publishes; none in a sandbox. */
  buildApprovals?: BuildApprovals;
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
  const uploadKey = () => ensureSecret(dependencies.dataDir, "encryption-key");
  const sandboxTools = sandboxToolsOf({ ...dependencies, uploadKey }, connections);
  return {
    name: "mcpAgents",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(connections, activity, dependencies.agentTokens),
    router: (_resolveSecurity, publicOrigin, resolveAgentSecurity, requestStop, graphql) =>
      mcpAgentRouter(publicOrigin, resolveAgentSecurity, {
        tools,
        toolParts: dependencies.toolParts,
        operations: createAgentOperations(graphql, dependencies.appPages(), {
          operations: dependencies.fileOperations(),
          links: createAgentFileLinkService({ orm: dependencies.orm, uploadKey }),
          recordTypes: dependencies.recordTypes(),
        }),
        activity,
        logger,
        sandboxes: sandboxTools,
        requestStop: stopOf(requestStop, logger),
      }),
    eventsBeforeCommit: closeReviewOnPublish(dependencies),
    jobs: deleteOldAgentActivityJob({ activity, logger }),
  };
}

function sandboxToolsOf(
  dependencies: McpAgentsDependencies & { uploadKey: () => Promise<string> },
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
    approvals: dependencies.buildApprovals,
    demoOwnerName: dependencies.demoOwnerName,
    readModulesOff: async () => [
      ...(await moduleOffRepository(dependencies.orm).readAll()).values(),
    ],
    packages: createModulePackageService({
      ...dependencies,
      files: createFileStorageService(),
      connections,
    }),
    review: createSandboxReviewService({
      ...dependencies,
      sandboxes,
      directoryOf: employeeDirectory,
    }),
  };
}
