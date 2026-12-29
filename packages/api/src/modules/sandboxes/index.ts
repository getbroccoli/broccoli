import { readFileSync } from "node:fs";
import { readSdl } from "@getbroccoli/sdk/graphql";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import type { Deployment } from "../../core/env";
import type { BuiltInModuleManifest } from "../../core/moduleManifest";
import {
  type BuildApprovals,
  createBuildApprovals,
  type ModulePackageCatalog,
  type ReleaseCapability,
  type SandboxReadoutService,
  type SandboxService,
} from "../../core/sandboxes";
import { type CreatorNames, createResolvers, type SandboxesOfLive } from "./graphql";

/** Studio: the owner's preview, with its build, publish, live copy and auto-publish. */
export function sandboxesModule(
  { sandboxes, release }: { sandboxes?: SandboxService; release: string },
  approvals: BuildApprovals | undefined,
  appMenuPaths: readonly string[],
  creatorNames: CreatorNames,
): BuiltInModuleManifest {
  // A sandbox's own server has no approvals: only live publishes.
  const live: SandboxesOfLive = approvals
    ? { service: sandboxes ?? null, release, appMenuPaths, creatorNames, approvals }
    : null;
  return {
    name: "sandboxes",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(live),
  };
}

/** Live's build approvals, which Studio and the owner's agent publish through; none in a sandbox. */
export function liveBuildApprovals(
  core: ModuleDependencies,
  {
    deployment,
    sandboxReadouts,
    release,
    releaseIdentity,
    releaseCapability,
  }: {
    deployment: Deployment;
    sandboxReadouts?: SandboxReadoutService;
    release: string;
    releaseIdentity?: string;
    releaseCapability?: ReleaseCapability;
  },
  packages: ModulePackageCatalog,
  appMenuPaths: readonly string[],
): BuildApprovals | undefined {
  if (deployment.mode === "sandbox") return undefined;
  return createBuildApprovals({
    ...core,
    release,
    releaseIdentity,
    releaseCapability,
    packages,
    liveMenuPaths: appMenuPaths,
    readouts: sandboxReadouts,
  });
}
