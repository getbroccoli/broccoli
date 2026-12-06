import { readFileSync } from "node:fs";
import { readSdl } from "@broccoli/sdk/graphql";

import type { BuiltInModuleManifest } from "../../core/moduleManifest";
import { createResolvers, type SandboxesOfLive } from "./graphql";

/** Settings › Sandboxes: the owner lists, creates, opens, restarts, resets, stops and deletes live's sandboxes. */
export function sandboxesModule(live: SandboxesOfLive): BuiltInModuleManifest {
  return {
    name: "sandboxes",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(live),
  };
}
