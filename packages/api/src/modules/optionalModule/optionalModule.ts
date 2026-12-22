import type {
  ModuleContribution,
  ModuleCreateDependencies,
  ModuleDefinition,
} from "@getbroccoli/sdk/module";

import type { MigrationJournal } from "../../core/db";
import type { PackageWeb } from "../../core/moduleManifest";

/** A module a build may leave out, as the server lists it. */
export interface OptionalModule {
  definition: ModuleDefinition<ModuleCreateDependencies, ModuleContribution>;
  /** Its own migrations, applied after core's; a module without tables has none. */
  migrations?: MigrationJournal;
  /** A module package's browser side; built-in modules have none. */
  web?: PackageWeb;
}
