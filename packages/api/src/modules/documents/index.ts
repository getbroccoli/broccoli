import { readFileSync } from "node:fs";

import { readSdl } from "@getbroccoli/sdk/graphql";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import { createFileStorageService } from "../../core/files";
import type { BuiltInModuleManifest } from "../../core/moduleManifest";
import { createDocumentService, documentRecordType } from "./app";
import { createResolvers } from "./graphql";
import { documentsRouter } from "./http";

// Public values.
export { createDocumentService, createDocumentSetupService, documentRecordType } from "./app";

// Public types.
export type { Document, DocumentCategory } from "./domain";
export type {
  AddDocumentInput,
  DocumentDownload,
  DocumentService,
  DocumentServiceDependencies,
  DocumentSetupService,
  EmployeeDocuments,
  MoveDocumentInput,
  RenameDocumentInput,
} from "./app";

/** An employee's documents: their files, categories and the history lines of changing them. */
export function documentsModule(
  dependencies: Pick<ModuleDependencies, "orm" | "transact" | "logger">,
): BuiltInModuleManifest {
  const documents = createDocumentService({
    ...dependencies,
    files: createFileStorageService(),
  });
  return {
    name: "documents",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(documents, dependencies.orm),
    recordTypes: { document: documentRecordType(dependencies.orm) },
    router: (resolveSecurity) => documentsRouter(documents, resolveSecurity, dependencies.logger),
  };
}
