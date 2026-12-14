import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { Records, RecordTypeRegistry } from "@getbroccoli/sdk/records";

import type { BuiltInModuleManifest } from "../core/moduleManifest";
import { recordsManifest } from "../core/records";
import { createRecordAuthorNames, createRecordPersonNames } from "./employees";
import { attachmentDeps } from "./recordAttachments";

/** The core records manifest, wired with the files, connections and people's names it reads. */
export function recordsModule(
  core: ModuleDependencies,
  recordTypes: RecordTypeRegistry,
  saveField: Records["saveField"],
  historyCauseLabels: Readonly<Record<string, string>>,
): BuiltInModuleManifest {
  return recordsManifest(
    core,
    recordTypes,
    attachmentDeps(core),
    createRecordAuthorNames(core),
    createRecordPersonNames(core),
    saveField,
    historyCauseLabels,
  );
}
