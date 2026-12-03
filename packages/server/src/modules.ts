import type { OptionalModule } from "@broccoli/api";
import { timeOffMigrations, timeOffModule } from "@broccoli/module-time-off";

import type { EnabledModules } from "./enabledModules";

/** The optional modules a build with `enabled` runs, in the order they start. */
export function optionalModules(enabled: EnabledModules): OptionalModule[] {
  return enabled.timeOff ? [{ definition: timeOffModule, migrations: timeOffMigrations }] : [];
}
