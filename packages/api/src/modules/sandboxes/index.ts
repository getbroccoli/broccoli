import { readFileSync } from "node:fs";
import { readSdl } from "@broccoli/sdk/graphql";
import type { ModuleDependencies } from "@broccoli/sdk/module";

import type { Deployment } from "../../core/env";
import type { BuiltInModuleManifest } from "../../core/moduleManifest";
import {
  createBuildApprovals,
  type ModulePackageCatalog,
  type SandboxService,
} from "../../core/sandboxes";
import { createResolvers, type SandboxesOfLive } from "./graphql";

/** Settings › Sandboxes: the owner lists, creates, opens, restarts, resets, stops and deletes live's sandboxes. */
export function sandboxesModule(
  core: ModuleDependencies,
  {
    deployment,
    sandboxes,
    release,
    releaseIdentity,
  }: {
    deployment: Deployment;
    sandboxes?: SandboxService;
    release: string;
    releaseIdentity?: string;
  },
  packages: ModulePackageCatalog,
): BuiltInModuleManifest {
  const live: SandboxesOfLive =
    deployment.mode === "sandbox"
      ? null
      : {
          service: sandboxes ?? null,
          release,
          approvals: createBuildApprovals({
            ...core,
            release,
            releaseIdentity,
            packages,
          }),
        };
  return {
    name: "sandboxes",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(live),
  };
}
