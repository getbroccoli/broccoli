import { readFileSync } from "node:fs";
import type { Orm } from "@broccoli/sdk/db";
import { readSdl } from "@broccoli/sdk/graphql";

import type { BuiltInModuleManifest } from "../moduleManifest";
import { createRecordHistoryReaderService } from "../records";
import type { ModuleOptionsService } from "./app";
import { createResolvers } from "./graphql";

// Public values.
export { createModuleOptionsService } from "./app";
export { parseModuleOptionDeclarations } from "./domain";

// Public types.
export type { ModuleOptionsService, ModuleOptionsView, ModuleOptionView } from "./app";

/** The modules' options in the API, and their history as a record type. */
export function moduleOptionsManifest(
  orm: Orm,
  service: ModuleOptionsService,
): BuiltInModuleManifest {
  const history = createRecordHistoryReaderService(orm, { module_options: service.recordType });
  return {
    name: "moduleOptions",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(service, history),
    recordTypes: { module_options: service.recordType },
  };
}
