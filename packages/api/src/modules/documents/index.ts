import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import type { Employees } from "@getbroccoli/sdk/employees";
import { readSdl } from "@getbroccoli/sdk/graphql";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";
import type { ProfileDefinitions } from "@getbroccoli/sdk/security";

import { createFileStorageService } from "../../core/files";
import type { BuiltInModuleManifest } from "../../core/moduleManifest";
import {
  createDocumentCategoryService,
  createDocumentFolderService,
  createDocumentService,
  createDocumentVisibilityService,
  createFirstDocumentCategoriesService,
  documentRecordType,
} from "./app";
import { createResolvers } from "./graphql";
import { documentFileOperations } from "./documentFileOperations";
import { documentsRouter } from "./http";

// Public values.
export {
  createDocumentCategoryService,
  type DocumentCategoryService,
  type DocumentCategorySetting,
  createDocumentFolderService,
  createDocumentService,
  createDocumentSetupService,
  createDocumentVisibilityService,
  createFirstDocumentCategoriesService,
  documentRecordType,
} from "./app";

/** An employee's documents: their files, categories and the history lines of changing them. */
export function documentsModule(
  dependencies: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
    employees: Employees;
    records: Records;
    /** The built-in profiles; a request reads the workspace's own on top of them. */
    profiles: ProfileDefinitions;
  },
): BuiltInModuleManifest {
  const documents = createDocumentService({
    ...dependencies,
    files: createFileStorageService(),
  });
  const categories = createDocumentCategoryService({ ...dependencies, newId: randomUUID });
  const folders = createDocumentFolderService(dependencies);
  const visibility = createDocumentVisibilityService(dependencies);
  const firstCategories = createFirstDocumentCategoriesService({
    ...dependencies,
    newId: randomUUID,
  });
  return {
    name: "documents",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(
      { documents, categories, folders, visibility, firstCategories },
      dependencies,
    ),
    recordTypes: { document: documentRecordType(dependencies.orm) },
    router: (resolveSecurity) => documentsRouter(documents, resolveSecurity, dependencies.logger),
    fileOperations: () => documentFileOperations(documents),
  };
}
