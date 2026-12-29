import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { CompanyCurrency } from "@getbroccoli/sdk/money";
import type { Records, RecordTypeRegistry } from "@getbroccoli/sdk/records";

import type { BuiltInModuleManifest } from "../core/moduleManifest";
import {
  type ReadEmployeesByUser,
  type ReadLabels,
  type RecordExportFormats,
  type RecordImportInputs,
  recordsManifest,
} from "../core/records";
import { createRecordPersonNames } from "./employees";
import { attachmentDeps } from "./recordAttachments";

/** The core records manifest, wired with the files, connections and people it reads. */
export function recordsModule(
  core: ModuleDependencies,
  recordTypes: RecordTypeRegistry,
  readEmployeesByUser: ReadEmployeesByUser,
  readLabels: ReadLabels,
  saveField: Records["saveField"],
  historyCauseLabels: Readonly<Record<string, string>>,
  companyCurrency: CompanyCurrency,
  imports: RecordImportInputs,
  exportFormats: RecordExportFormats,
): BuiltInModuleManifest {
  return recordsManifest(
    core,
    recordTypes,
    attachmentDeps(core),
    readEmployeesByUser,
    createRecordPersonNames(core),
    readLabels,
    saveField,
    historyCauseLabels,
    companyCurrency,
    imports,
    exportFormats,
  );
}
