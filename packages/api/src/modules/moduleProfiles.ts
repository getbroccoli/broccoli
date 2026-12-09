import type { ModuleManifest } from "@getbroccoli/sdk/module";
import type { RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { ProfileDefinitions } from "@getbroccoli/sdk/security";

import { permissionObjectOf } from "../core/records";
import {
  assembleProfiles,
  declaredOperations,
  type DeclaredOperation,
  type GrantableField,
} from "../core/security";

/** The build's permission profiles and the operations its modules declare, both from the same manifests. */
export interface ModuleProfiles {
  profiles: ProfileDefinitions;
  /** The module operations, for the editor's catalog and the operations checks. */
  operations: DeclaredOperation[];
}

/**
 * The build's permission profiles from its optional modules' declarations, by module id; each
 * module's own permission objects, read from its record types, get Admin's automatic grants. The
 * operations the same manifests declare come beside them, for the editor's catalog and checks.
 */
export function moduleProfiles(
  modules: ReadonlyMap<string, ModuleManifest & { recordTypes?: RecordTypeRegistry }>,
  fields: readonly GrantableField[],
): ModuleProfiles {
  const declaration = [...modules].map(([id, manifest]) => ({
    id,
    grants: manifest.grants,
    permissions: manifest.permissions,
    objects: Object.entries(manifest.recordTypes ?? {}).flatMap(([recordType, registration]) =>
      registration ? [permissionObjectOf(recordType as RecordType, registration)] : [],
    ),
  }));
  return {
    profiles: assembleProfiles(declaration, fields),
    operations: declaredOperations(declaration),
  };
}
