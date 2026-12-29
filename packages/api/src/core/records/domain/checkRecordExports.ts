import type { RecordExportRegistration, RecordTypeRegistry } from "@getbroccoli/sdk/records";

import { checkEach, isNamespacedBy, moduleProblem } from "../../../utils";
import { registrationOf } from "./registrationOf";

/** The formats records can be exported in, by the name their module registered them under. */
export type RecordExportFormats = Readonly<Record<string, RecordExportRegistration>>;

/** A module as the export check reads it: its id and the formats it adds. */
export interface RecordExportModule {
  id: string;
  recordExports?: RecordExportFormats;
}

/**
 * Every module's formats by name. Refuses, naming the module and the format, a name its module
 * does not namespace, which also keeps two modules' names apart, and a record type nobody has.
 */
export function checkRecordExports(
  modules: readonly RecordExportModule[],
  recordTypes: RecordTypeRegistry,
): RecordExportFormats {
  const declared = modules.flatMap(({ id, recordExports = {} }) =>
    Object.entries(recordExports).map(([name, format]) => ({ id, name, format })),
  );
  return Object.fromEntries(
    checkEach(declared, ({ id, name, format }) => {
      if (!isNamespacedBy(id, name)) {
        throw moduleProblem(id, `record export ${name} must be named ${id}.<name>`);
      }
      if (!registrationOf(recordTypes, format.recordType)) {
        throw moduleProblem(
          id,
          `record export ${name} exports ${String(format.recordType)}, which is no record type here`,
        );
      }
      return [name, format] as const;
    }),
  );
}
