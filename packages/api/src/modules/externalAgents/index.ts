import { readFileSync } from "node:fs";

import express from "express";
import { readSdl } from "@getbroccoli/sdk/graphql";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import type { Mode } from "../../core/env";
import type { ImportServices } from "../imports";
import { createExternalAgentServices } from "./app";
import { createResolvers } from "./graphql";
import { externalAgentFilesRouter, externalAgentRouter } from "./http";
import type { BuiltInModuleManifest } from "../../core/moduleManifest";

// Public values.
export {
  createExternalAgentActivity,
  createExternalAgentServices,
  createExternalAgentSessionService,
} from "./app";

/**
 * The owner's own coding agent, such as Claude Code or Codex, working on setup through a limited
 * session: it connects with a one-time code and maps staff files into the import, never approving.
 */
export function externalAgentsModule(
  dependencies: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
    mode: Mode;
    imports: Pick<ImportServices, "answeredMapping" | "originalFileReads">;
  },
): BuiltInModuleManifest {
  const services = createExternalAgentServices(dependencies);
  return {
    name: "externalAgents",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(dependencies.orm, dependencies.mode, services),
    router: (resolveSecurity) =>
      express
        .Router()
        .use(externalAgentRouter(services, dependencies.logger))
        .use(externalAgentFilesRouter(services, resolveSecurity)),
    events: {
      "imports.original_file_read_allowed": () => {
        services.files.notifyFileWaiting(PrincipalSecurityContext.system());
        return Promise.resolve();
      },
    },
  };
}
