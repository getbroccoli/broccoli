import { migratedRun } from "@broccoli/api/testing/globalSetup";

import { optionalModules } from "../../src/modules";

// The suites test the build with time off. The withoutTimeOff suite covers the other build.
export default migratedRun(
  optionalModules({ timeOff: true }).flatMap(({ migrations }) => (migrations ? [migrations] : [])),
);
