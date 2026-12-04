import type { OptionalModule } from "@broccoli/api";
import { fleetMigrations, fleetModule } from "@broccoli/module-fleet";

import { optionalModules } from "../../src/modules";

/** What the test server composes: the build with time off, and the example fleet, which no build ships. */
export const testModules: OptionalModule[] = [
  ...optionalModules({ timeOff: true }),
  { definition: fleetModule, migrations: fleetMigrations },
];
