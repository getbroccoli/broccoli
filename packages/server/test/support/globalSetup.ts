import { migratedRun } from "@broccoli/api/testing/globalSetup";

import { testModules } from "./testModules";

// Every test database of the run has the test server's migrations.
export default migratedRun(
  testModules.flatMap(({ migrations }) => (migrations ? [migrations] : [])),
);
