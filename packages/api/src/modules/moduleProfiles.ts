import type { ModuleManifest } from "@broccoli/sdk/module";
import type { RecordType, RecordTypeRegistry } from "@broccoli/sdk/records";
import type { ProfileDefinitions } from "@broccoli/sdk/security";

import { permissionObjectOf } from "../core/records";
import { assembleProfiles, type GrantableField } from "../core/security";

/**
 * The build's permission profiles from its optional modules' declarations, by module id; each
 * module's own permission objects, read from its record types, get Admin's automatic grants.
 */
export function moduleProfiles(
  modules: ReadonlyMap<string, ModuleManifest & { recordTypes?: RecordTypeRegistry }>,
  fields: readonly GrantableField[],
): ProfileDefinitions {
  return assembleProfiles(
    [...modules].map(([id, manifest]) => ({
      id,
      grants: manifest.grants,
      permissions: manifest.permissions,
      objects: Object.entries(manifest.recordTypes ?? {}).flatMap(([recordType, registration]) =>
        registration ? [permissionObjectOf(recordType as RecordType, registration)] : [],
      ),
    })),
    [...fields, ...recordTypeFields(modules)],
  );
}

/** Each module object's editable and sensitive fields, which its profiles may name in a grant. */
function recordTypeFields(
  modules: ReadonlyMap<string, ModuleManifest & { recordTypes?: RecordTypeRegistry }>,
): GrantableField[] {
  return [...modules].flatMap(([module, { recordTypes = {} }]) =>
    Object.values(recordTypes).flatMap((registration) => {
      if (!registration || !("permissions" in registration)) return [];
      const { object, editableFields, sensitiveFields = [] } = registration.permissions;
      return [
        ...editableFields.map((id) => ({ id, module, object, sensitive: false })),
        ...sensitiveFields.map((id) => ({ id, module, object, sensitive: true })),
      ];
    }),
  );
}
