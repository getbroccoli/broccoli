import { readFileSync } from "node:fs";
import type { Transact } from "@getbroccoli/sdk/db";
import type { Logger } from "@getbroccoli/sdk";
import { readSdl } from "@getbroccoli/sdk/graphql";

import type { BuiltInModuleManifest } from "../moduleManifest";
import { createRecordPortService } from "../records";
import { type AppPageService, createAppPageService } from "./app";
import { type AppPageModule, checkAppPages } from "./domain";
import { createResolvers } from "./graphql";

// Public values.
export { createAppPageService } from "./app";
export { appMenuOf, appMenuWarnings, checkAppPages } from "./domain";

// Public types.
export type { AppPageService, OpenedRecordPage } from "./app";
export type { AppMenuWarning, AppMenuWarningCode, AppPageModule, CheckedAppPage } from "./domain";

/**
 * The app pages a build serves: their menu, their actions and the records their params open.
 * Refuses the start on a page or action that fails its check.
 */
export function createAppPages(
  core: { transact: Transact; logger: Logger },
  modules: readonly AppPageModule[],
  recordTypes: Parameters<typeof createRecordPortService>[0],
): AppPageService {
  return createAppPageService({
    ...core,
    pages: checkAppPages(modules),
    // The check holds each name to <module id>.<name>, so no two modules share one.
    actions: Object.fromEntries(
      modules.flatMap((module) => Object.entries(module.pageActions ?? {})),
    ),
    records: createRecordPortService(recordTypes),
  });
}

/** The app pages' query and menu, as they open a record's page from the same service. */
export function appPagesModule(appPages: AppPageService): BuiltInModuleManifest {
  return {
    name: "appPages",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(appPages),
  };
}
