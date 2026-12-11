import { readFileSync } from "node:fs";
import { readSdl } from "@getbroccoli/sdk/graphql";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import type { Deployment } from "../../core/env";
import type { BuiltInModuleManifest } from "../../core/moduleManifest";
import {
  createBuildApprovals,
  type ModulePackageCatalog,
  type ReleaseCapability,
  type SandboxReadoutService,
  type SandboxService,
} from "../../core/sandboxes";
import { type CreatorNames, createResolvers, type SandboxesOfLive } from "./graphql";

/** Studio: the owner's preview, with its build, publish, live copy and auto-publish. */
export function sandboxesModule(
  core: ModuleDependencies,
  {
    deployment,
    sandboxes,
    sandboxReadouts,
    release,
    releaseIdentity,
    releaseCapability,
  }: {
    deployment: Deployment;
    sandboxes?: SandboxService;
    sandboxReadouts?: SandboxReadoutService;
    release: string;
    releaseIdentity?: string;
    releaseCapability?: ReleaseCapability;
  },
  packages: ModulePackageCatalog,
  appMenuPaths: readonly string[],
  creatorNames: CreatorNames,
): BuiltInModuleManifest {
  const live: SandboxesOfLive =
    deployment.mode === "sandbox"
      ? null
      : {
          service: sandboxes ?? null,
          release,
          appMenuPaths,
          creatorNames,
          approvals: createBuildApprovals({
            ...core,
            release,
            releaseIdentity,
            releaseCapability,
            packages,
            liveMenuPaths: appMenuPaths,
            readouts: sandboxReadouts,
          }),
        };
  return {
    name: "sandboxes",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(live),
  };
}
