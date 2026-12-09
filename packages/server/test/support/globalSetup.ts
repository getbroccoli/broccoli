import { migratedRun } from "@getbroccoli/api/testing/globalSetup";

import { optionalModules } from "../../src/modules";

// The suites test the build with time off. The withoutTimeOff suite covers the other build.
export default migratedRun(
  optionalModules({ timeOff: true }).flatMap(({ definition, migrations }) =>
    migrations ? [{ moduleId: definition.id, journal: migrations }] : [],
  ),
);
