import { readFileSync } from "node:fs";

import { readSdl } from "@getbroccoli/sdk/graphql";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { ProfileDefinitions } from "@getbroccoli/sdk/security";

import type { CustomFields } from "../../core/customFields";
import type { BuiltInModuleManifest } from "../../core/moduleManifest";
import type { DeclaredOperation } from "../../core/security";
import { createPermissionProfileService, permissionProfileRecordType } from "./app";
import { createResolvers } from "./graphql";

// Public values.
export { createCustomFieldsWithProfileHistory, createPermissionProfileService } from "./app";
export { definedLabel } from "./domain";

/** The workspace's permission profiles and the advanced editor's grid over them. */
export function permissionsModule({
  orm,
  transact,
  logger,
  profiles,
  declaredOperations = [],
  customFields,
  recordTypes,
}: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  /** The build's permission profiles, which stored custom profiles join at read time. */
  profiles: ProfileDefinitions;
  /** The operations the build's modules declare, with their labels for the editor's catalog; none when a caller needs only grants. */
  declaredOperations?: readonly DeclaredOperation[];
  /** The active custom fields, for the labels of the editor's catalog. */
  customFields: CustomFields;
  /** Every record type the build registers, so the catalog reads fields made sensitive later. */
  recordTypes: () => RecordTypeRegistry;
}): BuiltInModuleManifest {
  return {
    name: "permissions",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(
      createPermissionProfileService({
        orm,
        transact,
        logger,
        profiles,
        declaredOperations,
        customFields,
        recordTypes,
      }),
    ),
    recordTypes: { permission_profile: permissionProfileRecordType(orm) },
  };
}

// Public types.
export type { EditableProfile, PermissionProfileService } from "./app";
