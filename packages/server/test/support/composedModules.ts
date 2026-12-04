import { startServersWith } from "@broccoli/api/testing";

import { testModules } from "./testModules";

// The suites test the build with time off, plus the example fleet. The withoutTimeOff suite covers the other build.
startServersWith(testModules);
