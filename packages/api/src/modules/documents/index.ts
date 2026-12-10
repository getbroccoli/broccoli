import { readFileSync } from "node:fs";

import type { Employees } from "@getbroccoli/sdk/employees";
import { readSdl } from "@getbroccoli/sdk/graphql";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import { createFileStorageService } from "../../core/files";
import type { BuiltInModuleManifest } from "../../core/moduleManifest";
import { createDocumentAccess, createDocumentService, documentRecordType } from "./app";
import { createResolvers } from "./graphql";
import { documentsRouter } from "./http";

// Public values.
export {
  createDocumentAccess,
  type DocumentAccess,
  createDocumentCategoryService,
  type DocumentCategoryService,
  type DocumentCategorySetting,
  createDocumentService,
  createDocumentSetupService,
  documentRecordType,
} from "./app";

/** An employee's documents: their files, categories and the history lines of changing them. */
export function documentsModule(
  dependencies: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
    employees: Employees;
  },
): BuiltInModuleManifest {
  const documents = createDocumentService({
    ...dependencies,
    files: createFileStorageService(),
  });
  const access = createDocumentAccess({ orm: dependencies.orm, logger: dependencies.logger });
  return {
    name: "documents",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(documents, dependencies.orm, dependencies.employees, access),
    recordTypes: { document: documentRecordType(dependencies.orm, access) },
    router: (resolveSecurity) => documentsRouter(documents, resolveSecurity, dependencies.logger),
  };
}
