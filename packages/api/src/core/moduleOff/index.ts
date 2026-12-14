import { readFileSync } from "node:fs";
import { readSdl } from "@getbroccoli/sdk/graphql";

import type { BuiltInModuleManifest } from "../moduleManifest";
import type { ModuleOffService } from "./app";
import { createResolvers } from "./graphql";

// Public values.
export { createModuleOffService } from "./app";
export { moduleOffRepository } from "./db";
export { moduleNameOf, modulesOffOf } from "./domain";

// Public types.
export type { ModuleOffService, OptionalModuleView } from "./app";
export type { CatalogueModule, ModuleOffRow } from "./domain";

/** Settings › Modules in the API: which optional modules are off, and the switches. */
export function moduleOffManifest(service: ModuleOffService): BuiltInModuleManifest {
  return {
    name: "moduleOff",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(service),
  };
}
