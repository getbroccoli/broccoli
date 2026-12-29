import type { Orm } from "@getbroccoli/sdk/db";

import type { CustomFields } from "../core/customFields";
import { withLabels } from "../core/labels";
import type { BuiltInModuleManifest } from "../core/moduleManifest";
import { withFormulaFields, withPortReferences } from "../core/records";
import { collectRegistrations } from "../utils";

/** Every record type the modules register, for history, cloning and the records handle. */
export function allRecordTypesOf(
  manifests: readonly BuiltInModuleManifest[],
  customFields: CustomFields,
  orm: Orm,
) {
  return customFields.addTo(
    withLabels(
      withFormulaFields(
        withPortReferences(
          collectRegistrations(
            "record type",
            manifests.flatMap(({ recordTypes }) => (recordTypes ? [recordTypes] : [])),
          ),
        ),
      ),
      orm,
    ),
  );
}
