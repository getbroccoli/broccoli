import type { ModuleManifest } from "@broccoli/sdk/module";
import type { RecordTypeRegistry } from "@broccoli/sdk/records";
import type { ProfileDefinitions } from "@broccoli/sdk/security";

import { permissionObjectsOf } from "../core/records";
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
      objects: permissionObjectsOf(manifest.recordTypes),
    })),
    fields,
  );
}
