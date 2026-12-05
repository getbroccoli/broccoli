import type { ModuleJournal } from "../../core/db";
import type { ModulePackageWeb } from "../../core/moduleManifest";
import type { OptionalModule } from "./optionalModule";

/** The migrations and package web files the build's optional modules bring, in start order. */
export function moduleFiles(modules: readonly OptionalModule[]): {
  migrations: ModuleJournal[];
  packageWeb: ModulePackageWeb[];
} {
  return {
    migrations: modules.flatMap(({ definition, migrations }) =>
      migrations ? [{ moduleId: definition.id, journal: migrations }] : [],
    ),
    packageWeb: modules.flatMap(({ definition, web }) =>
      web ? [{ moduleId: definition.id, web }] : [],
    ),
  };
}
