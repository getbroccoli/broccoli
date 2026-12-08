import { readFileSync } from "node:fs";

import { readSdl } from "@broccoli/sdk/graphql";
import type { ModuleDependencies } from "@broccoli/sdk/module";
import type { ProfileDefinitions } from "@broccoli/sdk/security";

import type { BuiltInModuleManifest } from "../../core/moduleManifest";
import { createPermissionProfileService, permissionProfileRecordType } from "./app";
import { createResolvers } from "./graphql";

// Public values.
export { createPermissionProfileService } from "./app";

/** The workspace's permission profiles and the advanced editor's grid over them. */
export function permissionsModule({
  orm,
  transact,
  logger,
  profiles,
}: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  /** The build's permission profiles, which stored custom profiles join at read time. */
  profiles: ProfileDefinitions;
}): BuiltInModuleManifest {
  return {
    name: "permissions",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(createPermissionProfileService({ orm, transact, logger, profiles })),
    recordTypes: { permission_profile: permissionProfileRecordType(orm) },
  };
}

// Public types.
export type { EditableProfile, PermissionProfileService } from "./app";
