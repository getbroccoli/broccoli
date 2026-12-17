import type { Logger } from "@getbroccoli/sdk";
import type { ModuleManifest } from "@getbroccoli/sdk/module";
import type { RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { ProfileDefinitions } from "@getbroccoli/sdk/security";

import { permissionObjectOf } from "../core/records";
import {
  assembleProfiles,
  declaredOperations,
  type DeclaredOperation,
  type GrantableField,
  permissionObjectProperty,
} from "../core/security";
import { isNamespacedBy } from "../utils";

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
  logger: Logger,
): ModuleProfiles {
  const registeredFields = [...fields];
  const declaration = [...modules].map(([id, manifest]) => {
    const recordTypes = manifest.recordTypes ?? {};
    const objects = new Set(
      Object.entries(recordTypes).flatMap(([recordType, registration]) => {
        if (!registration) return [];
        const object = permissionObjectOf(recordType as RecordType, registration);
        if ("permissions" in registration && isNamespacedBy(id, object)) {
          for (const field of registration.port?.fields ?? []) {
            if (!registration.permissions.sensitiveFields?.includes(field.name)) {
              registeredFields.push({ id: field.name, object, module: id, sensitive: false });
            }
          }
        }
        return [object];
      }),
    );
    const properties = Object.fromEntries(
      [...objects].flatMap((object) => {
        const property = permissionObjectProperty(recordTypes, object);
        return property ? [[object, property] as const] : [];
      }),
    );
    return {
      id,
      grants: manifest.grants,
      permissions: manifest.permissions,
      objects: [...objects],
      properties,
    };
  });
  const profiles = assembleProfiles(declaration, registeredFields);
  logCoreGrants(modules, logger);
  return { profiles, operations: declaredOperations(declaration) };
}

/** Logs each core grant the assembled profiles applied, once they passed their checks. */
function logCoreGrants(modules: ReadonlyMap<string, ModuleManifest>, logger: Logger): void {
  for (const [moduleId, manifest] of modules) {
    for (const { key: profileKey, coreGrants = [] } of manifest.permissions?.profiles ?? []) {
      for (const { key: grantKey, object } of coreGrants) {
        logger.info({ moduleId, profileKey, grantKey, object }, "Core grant applied");
      }
    }
  }
}
