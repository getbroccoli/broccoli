import { readFileSync } from "node:fs";

import { readSdl } from "@getbroccoli/sdk/graphql";

import type { BuiltInModuleManifest } from "../moduleManifest";
import type { PageListViewDependencies } from "./app";
import { createResolvers } from "./graphql";

// Public values.
export { createListViewService } from "./app";

// Public types.
export type { DeleteListViewInput, ListView, ListViewService, SaveListViewInput } from "./app";

/** The signed-in person's saved record-list views, as GraphQL queries and mutations. */
export function listViewsManifest(dependencies: PageListViewDependencies): BuiltInModuleManifest {
  return {
    name: "listViews",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(dependencies),
  };
}
