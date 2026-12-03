import { readFileSync } from "node:fs";
import { readSdl } from "@broccoli/sdk/graphql";
import type { ModuleManifest } from "@broccoli/sdk/module";

import { createDemoService } from "./app";
import { createResolvers } from "./graphql";

// Public values.
export { createDemoFillService, createDemoService } from "./app";

/** The sample company an owner can start with instead of importing their people; and exiting it. */
export function demoModule(dependencies: Parameters<typeof createDemoService>[0]): ModuleManifest {
  return {
    name: "demo",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(createDemoService(dependencies)),
  };
}
