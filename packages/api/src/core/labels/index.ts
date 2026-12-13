import { readFileSync } from "node:fs";
import type { Logger } from "@getbroccoli/sdk";
import { readSdl } from "@getbroccoli/sdk/graphql";

import type { BuiltInModuleManifest } from "../moduleManifest";
import type { LabelService } from "./app";
import { createResolvers } from "./graphql";

export { createLabelService, withLabels, type LabelService } from "./app";

export function labelsManifest(labels: LabelService, logger: Logger): BuiltInModuleManifest {
  return {
    name: "labels",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(labels),
    events: {
      "labels.recordChanged": (change) =>
        Promise.resolve(logger.info(change, "Record labels changed")),
    },
  };
}
