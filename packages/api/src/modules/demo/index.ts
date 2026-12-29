import { readFileSync } from "node:fs";
import { readSdl } from "@getbroccoli/sdk/graphql";

import { createDemoService } from "./app";
import { createResolvers } from "./graphql";
import type { BuiltInModuleManifest } from "../../core/moduleManifest";

// Public values.
export {
  createDemoFillService,
  createDemoService,
  createPackageDemoFill,
  prepareDemoPeople,
} from "./app";
export {
  DEMO_OWNER_NAME,
  DEMO_PEOPLE_PARTNER,
  DEMO_PEOPLE_PARTNER_KEY,
  demoPeople,
} from "./domain";
export type { PackageDemoFillService } from "./app";

/** The sample company an owner can start with instead of importing their people; and exiting it. */
export function demoModule(
  dependencies: Parameters<typeof createDemoService>[0],
): BuiltInModuleManifest {
  return {
    name: "demo",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(createDemoService(dependencies)),
  };
}
