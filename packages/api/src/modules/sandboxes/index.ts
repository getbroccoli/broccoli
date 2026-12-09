import { readFileSync } from "node:fs";
import { readSdl } from "@getbroccoli/sdk/graphql";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import type { Deployment } from "../../core/env";
import type { BuiltInModuleManifest } from "../../core/moduleManifest";
import {
  createBuildApprovals,
  type ModulePackageCatalog,
  type ReleaseCapability,
  type SandboxService,
  managedSlotPreparation,
} from "../../core/sandboxes";
import type { TaskService } from "../../core/tasks";
import { createResolvers, type SandboxesOfLive } from "./graphql";

/** Settings › Sandboxes: the owner lists, creates, opens, restarts, resets, stops and deletes live's sandboxes. */
export function sandboxesModule(
  core: ModuleDependencies,
  {
    deployment,
    sandboxes,
    release,
    releaseIdentity,
    releaseCapability,
    tasks,
  }: {
    deployment: Deployment;
    sandboxes?: SandboxService;
    release: string;
    releaseIdentity?: string;
    releaseCapability?: ReleaseCapability;
    tasks: Pick<TaskService, "listMyOpenTasksOnRecords">;
  },
  packages: ModulePackageCatalog,
): BuiltInModuleManifest {
  const preparation = managedSlotPreparation(core, deployment, sandboxes?.composedSlots ?? []);
  const live: SandboxesOfLive =
    deployment.mode === "sandbox"
      ? null
      : {
          service: sandboxes ?? null,
          preparation,
          release,
          approvals: createBuildApprovals({
            ...core,
            release,
            releaseIdentity,
            releaseCapability: deployment.mode === "self_hosted" ? releaseCapability : undefined,
            packages,
          }),
        };
  return {
    name: "sandboxes",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(live, tasks),
  };
}
