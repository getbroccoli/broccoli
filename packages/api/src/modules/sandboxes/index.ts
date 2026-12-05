import { readFileSync } from "node:fs";
import { readSdl } from "@broccoli/sdk/graphql";

import type { BuiltInModuleManifest } from "../../core/moduleManifest";
import type { SandboxService } from "../../core/sandboxes";
import { createResolvers } from "./graphql";

/** Settings › Sandboxes: the owner lists, creates, opens and stops live's sandboxes. */
export function sandboxesModule(sandboxes: SandboxService | null): BuiltInModuleManifest {
  return {
    name: "sandboxes",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(sandboxes),
  };
}
