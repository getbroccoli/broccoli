import { readFileSync } from "node:fs";
import type { Transact } from "@getbroccoli/sdk/db";
import type { Logger } from "@getbroccoli/sdk";
import { readSdl } from "@getbroccoli/sdk/graphql";

import type { BuiltInModuleManifest } from "../moduleManifest";
import { createRecordPortService } from "../records";
import { createAppPageService } from "./app";
import { type AppPageModule, checkAppPages } from "./domain";
import { createResolvers } from "./graphql";

// Public values.
export { createAppPageService } from "./app";
export { appMenuOf, checkAppPages } from "./domain";

// Public types.
export type { AppPageService } from "./app";
export type { AppPageModule, CheckedAppPage } from "./domain";

/**
 * App pages: pages modules show in the main layout at their own addresses, and the page actions
 * their buttons call. Refuses the start on a page or action that fails its check.
 */
export function appPagesModule(
  core: { transact: Transact; logger: Logger },
  modules: readonly AppPageModule[],
  recordTypes: Parameters<typeof createRecordPortService>[0],
): BuiltInModuleManifest {
  const appPages = createAppPageService({
    ...core,
    pages: checkAppPages(modules),
    // The check holds each name to <module id>.<name>, so no two modules share one.
    actions: Object.fromEntries(
      modules.flatMap((module) => Object.entries(module.pageActions ?? {})),
    ),
    records: createRecordPortService(recordTypes),
  });
  return {
    name: "appPages",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(appPages),
  };
}
