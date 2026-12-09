import type { CustomFields } from "../core/customFields";
import type { BuiltInModuleManifest } from "../core/moduleManifest";
import { withPortReferences } from "../core/records";
import { collectRegistrations } from "../utils";

/** Every record type the modules register, for history, cloning and the records handle. */
export function allRecordTypesOf(
  manifests: readonly BuiltInModuleManifest[],
  customFields: CustomFields,
) {
  return customFields.addTo(
    withPortReferences(
      collectRegistrations(
        "record type",
        manifests.flatMap(({ recordTypes }) => (recordTypes ? [recordTypes] : [])),
      ),
    ),
  );
}
