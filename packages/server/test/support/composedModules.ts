import { startServersWith } from "@getbroccoli/api/testing";

import { optionalModules } from "../../src/modules";

// The suites test the build with time off. The withoutTimeOff suite covers the other build.
startServersWith(optionalModules({ timeOff: true }));
