import type { OptionalModule } from "@getbroccoli/api";
import { timeOffMigrations, timeOffModule, timeOffSandboxSeed } from "@getbroccoli/module-time-off";

import type { EnabledModules } from "./enabledModules";

/** The optional modules a build with `enabled` runs, in the order they start. */
export function optionalModules(enabled: EnabledModules): OptionalModule[] {
  return enabled.timeOff ? [{ definition: timeOffModule, migrations: timeOffMigrations }] : [];
}

/** Live and the prepare entry use only the seed part built into this release. */
export function builtInTimeOffSeed(enabled: EnabledModules) {
  return enabled.timeOff ? timeOffSandboxSeed : undefined;
}
