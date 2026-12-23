import { readFileSync } from "node:fs";
import { readSdl } from "@getbroccoli/sdk/graphql";
import type { JobHandlers } from "@getbroccoli/sdk/jobs";

import type { BuiltInModuleManifest } from "../moduleManifest";
import type { ModuleOffService } from "./app";
import { createResolvers } from "./graphql";

// Public values.
export { createModuleOffService, stoppedModuleEmailsJob } from "./app";
export { moduleOffRepository } from "./db";
export {
  MODULE_OFF_CAUSES,
  MODULE_STOP_REASONS_STORED,
  moduleNameOf,
  modulesOffOf,
} from "./domain";

// Public types.
export type { ModuleOffService, OptionalModuleView } from "./app";
export type { CatalogueModule, ModuleOffRow } from "./domain";

/** Settings › Manage modules in the API: which optional modules are off, the switches, and the owner's emails. */
export function moduleOffManifest(
  service: ModuleOffService,
  jobs: JobHandlers,
): BuiltInModuleManifest {
  return {
    name: "moduleOff",
    jobs,
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(service),
  };
}
